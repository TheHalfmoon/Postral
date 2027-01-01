import { PostActivity } from '@postral/orchestrator/activities/post.activity';
import {
  ActivityFailure,
  ApplicationFailure,
  isCancellation,
  patched,
  startChild,
  proxyActivities,
  sleep,
  defineSignal,
  setHandler,
} from '@temporalio/workflow';
import dayjs from 'dayjs';
import { Integration } from '@prisma/client';
import { capitalize, sortBy } from 'lodash';
import { PostResponse } from '@postral/nestjs-libraries/integrations/social/social.integrations.interface';
import { makeId } from '@postral/nestjs-libraries/services/make.is';
import {
  TimeoutFailure,
  TimeoutType,
  TypedSearchAttributes,
} from '@temporalio/common';
import { postId as postIdSearchParam } from '@postral/nestjs-libraries/temporal/temporal.search.attribute';

// The first heartbeat follows a 15s interval. A provider may have accepted a
// write before the first heartbeat reaches Temporal.
const HEARTBEAT_TIMEOUT = 3 * 60 * 1000;

const proxyTaskQueue = (taskQueue: string) => {
  return proxyActivities<PostActivity>({
    startToCloseTimeout: '10 minute',
    taskQueue,
    retry: {
      maximumAttempts: 3,
      backoffCoefficient: 1,
      initialInterval: '2 minutes',
    },
  });
};

// postComment publishes through providers that can legitimately run long
// (media conversion + upload), so it gets a large time budget. The
// heartbeat timeout detects a stalled worker. No SDK retries: an
// automatic retry of a heartbeat timeout would run again even when the first
// attempt did publish, duplicating the comment. The workflow decides whether
// a failure is safe to retry (see handleActivityError).
const proxyCommentTaskQueue = (taskQueue: string) => {
  return proxyActivities<PostActivity>({
    startToCloseTimeout: '30 minute',
    heartbeatTimeout: HEARTBEAT_TIMEOUT,
    taskQueue,
    retry: {
      maximumAttempts: 1,
    },
  });
};

// checkPostStatus is a single read-only status call, so it gets a short timeout
// and fast retries - retrying it can never duplicate a post.
const proxyCheckTaskQueue = (taskQueue: string) => {
  return proxyActivities<PostActivity>({
    startToCloseTimeout: '2 minute',
    taskQueue,
    retry: {
      maximumAttempts: 3,
      backoffCoefficient: 1,
      initialInterval: '10 seconds',
    },
  });
};

// postSocialPending / finalizePost run irreversible publishing mutations, so no
// automatic retries - a retried activity whose previous (timed-out) attempt
// still completed in the background would publish twice. The workflow retries
// deliberately, and treats timeouts as "outcome unknown".
// Even a heartbeat timeout without details can follow a successful write.
const proxyMutationTaskQueue = (taskQueue: string) => {
  return proxyActivities<PostActivity>({
    startToCloseTimeout: '30 minute',
    heartbeatTimeout: HEARTBEAT_TIMEOUT,
    taskQueue,
    retry: {
      maximumAttempts: 1,
    },
  });
};

const {
  getPostsList,
  getPost,
  inAppNotification,
  changeState,
  updatePost,
  setPostNote,
  sendWebhooks,
  isCommentable,
} = proxyActivities<PostActivity>({
  startToCloseTimeout: '10 minute',
  retry: {
    maximumAttempts: 3,
    backoffCoefficient: 1,
    initialInterval: '2 minutes',
  },
});

const poke = defineSignal('poke');

const iterate = Array.from({ length: 5 });

// ~30 minutes at 20s interval (longer than the old in-activity loop, timers are
// free). Multi-item flows (stories, chunked uploads) consume several checks per
// item, so the budget must cover the largest realistic post, not one poll cycle.
const maxPendingChecks = 90;

export async function postWorkflowV113({
  taskQueue,
  postId,
  organizationId,
  postNow = false,
}: {
  taskQueue: string;
  postId: string;
  organizationId: string;
  postNow?: boolean;
}) {
  // Dynamic task queue, for concurrency
  const {
    getIntegrationById,
    refreshTokenWithCause,
    internalPlugs,
    globalPlugs,
    processInternalPlug,
    processPlug,
  } = proxyTaskQueue(taskQueue);

  const { checkPostStatus } = proxyCheckTaskQueue(taskQueue);

  const { postComment } = proxyCommentTaskQueue(taskQueue);

  const { postSocialPending, finalizePost } = proxyMutationTaskQueue(taskQueue);

  let poked = false;
  setHandler(poke, () => {
    poked = true;
  });

  // get all the posts and comments to post
  const firstPost = await getPost(organizationId, postId);

  // in case doesn't exists for some reason, fail it
  if (!firstPost) {
    await changeState(postId, 'ERROR', 'No Post');
    return;
  }

  // Starting a schedule is asynchronous. A later save can return the post
  // to drafts before the worker even reads it. Leave that newer edit intact.
  if (firstPost.state === 'DRAFT' && patched('post-v113-draft-at-start')) {
    return;
  }

  if (!postNow && firstPost.state !== 'QUEUE') {
    await changeState(firstPost.id, 'ERROR', 'Already posted', [firstPost]);
    return;
  }

  // wait for the scheduled publish date
  if (!postNow) {
    await sleep(
      dayjs(firstPost.publishDate).isBefore(dayjs())
        ? 0
        : dayjs(firstPost.publishDate).diff(dayjs(), 'millisecond')
    );
  }

  // Captured AFTER the scheduling sleep: the repeat-post delay is
  // "interval minus time spent publishing", so it must be measured from the
  // publish time, not from when the workflow was started. Measuring from the
  // workflow start subtracted the whole scheduling wait from the interval
  // (a post scheduled further out than its interval repeated immediately).
  const startTime = new Date();

  const postsListBefore = await getPostsList(organizationId, postId);
  const [post] = postsListBefore;

  if (!post) {
    await changeState(postId, 'ERROR', 'No Post');
    return;
  }

  // The timer can also wake while cancellation is still in flight.
  // Repeat runs use PUBLISHED, so only a draft suppresses those runs.
  if (post.state === 'DRAFT' && patched('post-v113-draft-after-wait')) {
    return;
  }

  // if refresh is needed from last time, let's inform the user
  if (post.integration?.refreshNeeded) {
    await inAppNotification(
      post.organizationId,
      `We couldn't post to ${post.integration?.providerIdentifier} for ${post?.integration?.name}`,
      `We couldn't post to ${post.integration?.providerIdentifier} for ${post?.integration?.name} because you need to reconnect it. Please enable it and try again.`,
      true,
      false,
      'info'
    );

    await changeState(
      postsListBefore[0].id,
      'ERROR',
      'Refresh channel needed',
      postsListBefore
    );
    return;
  }

  // if it's disabled, inform the user
  if (post.integration?.disabled) {
    await inAppNotification(
      post.organizationId,
      `We couldn't post to ${post.integration?.providerIdentifier} for ${post?.integration?.name}`,
      `We couldn't post to ${post.integration?.providerIdentifier} for ${post?.integration?.name} because it's disabled. Please enable it and try again.`,
      true,
      false,
      'info'
    );

    await changeState(
      postsListBefore[0].id,
      'ERROR',
      'Channel disabled',
      postsListBefore
    );
    return;
  }

  // Do we need to post comment for this social?
  const toComment: boolean =
    postsListBefore.length === 1
      ? false
      : await isCommentable(post.integration);

  const postsList = toComment ? postsListBefore : [postsListBefore[0]];

  // list of all the saved results
  const postsResults: PostResponse[] = [];

  // Every catch block below used to repeat the same failure classification, so
  // it is centralized here: detect the failure type, refresh the token when
  // needed, and tell the caller what to do.
  // 'retry' - the token was refreshed, or a historical retry is being replayed
  // 'unconfirmed' - a publishing mutation may have reached the provider
  // 'stop' - the token could not be refreshed
  // 'bad-body' - the platform rejected the action
  // 'timeout' - the activity timed out, its outcome is unknown
  // 'unknown' - anything else (transient errors)
  const handleActivityError = async (
    err: unknown,
    getIntegration?: () => Promise<any>,
    mutation?: boolean
  ): Promise<{
    type: 'retry' | 'stop' | 'bad-body' | 'timeout' | 'unknown' | 'unconfirmed';
    message: string;
  }> => {
    // Keep the former commands when replaying histories without this marker.
    // New decisions must never use missing heartbeats as proof of non-delivery.
    const protectWrite = mutation && patched('post-v113-uncertain-mutations');
    if (
      err instanceof ActivityFailure &&
      err.cause instanceof TimeoutFailure
    ) {
      if (protectWrite) return { type: 'unconfirmed', message: '' };
      if (
        mutation &&
        err.cause.timeoutType === TimeoutType.HEARTBEAT &&
        !err.cause.lastHeartbeatDetails
      ) {
        return { type: 'retry', message: '' };
      }
      return { type: 'timeout', message: '' };
    }

    const cause =
      err instanceof ActivityFailure && err.cause instanceof ApplicationFailure
        ? err.cause
        : undefined;

    if (cause?.type === 'refresh_token') {
      const refresh = await refreshTokenWithCause(
        getIntegration ? await getIntegration() : post.integration,
        cause.message || ''
      );
      if (!refresh || !refresh.accessToken) {
        return { type: 'stop', message: cause.message || '' };
      }

      if (!getIntegration) {
        post.integration.token = refresh.accessToken;
      }

      return { type: 'retry', message: cause.message || '' };
    }

    if (cause?.type === 'bad_body') {
      return { type: 'bad-body', message: cause.message || '' };
    }

    return { type: protectWrite ? 'unconfirmed' : 'unknown', message: '' };
  };

  // The platform may have accepted the post but we can't confirm it was
  // published - mark the error with a distinct message so the user checks the
  // account before reposting manually and duplicating it.
  const markUnconfirmed = async (err: any) => {
    await changeState(postsList[0].id, 'ERROR', err, postsList);
    await inAppNotification(
      post.organizationId,
      `We couldn't confirm your post on ${capitalize(
        post.integration?.providerIdentifier
      )}`,
      `Your post was sent to ${capitalize(
        post.integration?.providerIdentifier
      )}, but we couldn't confirm it was published. Please check your ${
        post?.integration?.name
      } account before posting again to avoid duplicates.`,
      true,
      false,
      'fail'
    );
  };

  // The post/comment was already accepted by the platform but returned as
  // "pending": poll the read-only status check with durable timers until it
  // completes. Errors are fully handled here (never rethrown), otherwise they
  // would bubble to the posting retry loop and re-run the publish.
  const resolvePending = async (
    pending: PostResponse
  ): Promise<PostResponse | false> => {
    let pendingData = pending.pendingData;
    let errorAttempts = 0;
    for (let check = 0; check < maxPendingChecks; check++) {
      // Only the status read can be repeated after an ambiguous failure.
      let finalizing = false;
      try {
        let result = await checkPostStatus(post.integration, pendingData);

        // commit the check's state BEFORE finalizePost runs: if finalize dies
        // mid-mutation, the next check must see what it had already authorized,
        // so providers can detect the interrupted attempt instead of running
        // the mutation again
        if (result.status !== 'completed') {
          pendingData = result.pendingData;
        }

        // polling is done, run the remaining provider mutations
        if (result.status === 'ready') {
          finalizing = true;
          result = await finalizePost(post.integration, result.pendingData);
        }

        if (result.status === 'completed') {
          return {
            id: pending.id,
            postId: result.postId,
            releaseURL: result.releaseURL,
            status: 'success',
            note: result.note,
          };
        }

        pendingData = result.pendingData;

        // a fully successful iteration proves the platform is reachable: the
        // error budget bounds consecutive failures, not blips accumulated over
        // a long upload
        errorAttempts = 0;
      } catch (err) {
        const handle = await handleActivityError(err, undefined, finalizing);

        // Check again after a successful token refresh.
        if (handle.type === 'retry') {
          continue;
        }

        // the token could not be refreshed while checking, but the platform
        // already accepted the post - warn about a possible live post
        if (handle.type === 'stop' || handle.type === 'unconfirmed') {
          await markUnconfirmed(err);
          return false;
        }

        // the platform explicitly failed the post, it was not published
        if (handle.type === 'bad-body') {
          await changeState(postsList[0].id, 'ERROR', err, postsList);
          await inAppNotification(
            post.organizationId,
            `Error posting on ${post.integration?.providerIdentifier} for ${post?.integration?.name}`,
            `An error occurred while posting on ${
              post.integration?.providerIdentifier
            }${handle.message ? `: ${handle.message}` : ``}`,
            true,
            false,
            'fail'
          );
          return false;
        }

        // unknown error on a read-only check, retry a few more times
        errorAttempts++;
        if (errorAttempts >= iterate.length) {
          break;
        }
      }

      // the platform is still processing, wait before the next check
      await sleep('20 seconds');
    }

    // no verdict from the platform after all the checks
    await markUnconfirmed('Could not confirm the post status');
    return false;
  };

  // iterate over the posts
  for (let i = 0; i < postsList.length; i++) {
    const before = postsResults.length;
    // once the platform accepted the post, the catch below must never retry
    // the publish - retrying after updatePost / notification errors would
    // duplicate the post
    let posted = false;
    let updated = false;
    // this is a small trick to repeat an action in case of token refresh
    for (const _ of iterate) {
      let publishing = false;
      try {
        // first post the main post
        if (i === 0) {
          publishing = true;
          postsResults.push(
            ...(await postSocialPending(post.integration as Integration, [
              postsList[i],
            ]))
          );

          // then post the comments if any
        } else {
          if (postsList[i].delay) {
            await sleep(60000 * Math.max(0, Number(postsList[i].delay ?? 0)));
          }

          publishing = true;
          postsResults.push(
            ...(await postComment(
              postsResults[0].postId,
              postsResults.length === 1
                ? undefined
                : postsResults[i - 1].postId,
              post.integration,
              [postsList[i]]
            ))
          );
        }

        posted = true;

        // the platform accepted the post but is still processing it: resolve
        // it here before marking anything, resolvePending handles its own
        // errors so a failed status check can never re-run the publish above
        if (postsResults[i].status === 'pending') {
          let resolved: PostResponse | false = false;
          try {
            resolved = await resolvePending(postsResults[i]);
          } catch (err) {
            // never let a pending-resolution error reach the outer catch, it
            // would retry the post and duplicate it. Best-effort error state,
            // otherwise the post stays in QUEUE and the missing-posts sweep
            // would re-publish it.
            try {
              await markUnconfirmed(err);
            } catch (e) {
              /**empty**/
            }
            resolved = false;
          }
          if (!resolved) {
            return false;
          }
          postsResults[i] = resolved;
        }

        // mark post as successful
        await updatePost(
          postsList[i].id,
          postsResults[i].postId,
          postsResults[i].releaseURL
        );
        updated = true;

        if (i === 0) {
          // send notification on a sucessful post
          await inAppNotification(
            post.integration.organizationId,
            `Your post has been published on ${capitalize(
              post.integration.providerIdentifier
            )}`,
            `Your post has been published on ${capitalize(
              post.integration.providerIdentifier
            )} at ${postsResults[0].releaseURL}`,
            true,
            true
          );
        }

        if (i === 0 && postsResults[0].note) {
          // emailed once per channel, the next notes are in-app only
          const firstNote = await setPostNote(
            postsList[0].id,
            postsResults[0].note
          );
          await inAppNotification(
            post.integration.organizationId,
            `A note about your post on ${capitalize(
              post.integration.providerIdentifier
            )}`,
            postsResults[0].note,
            firstNote,
            false,
            'info'
          );
        }

        // break the current while to move to the next post
        break;
      } catch (err) {
        // the post is already live: never re-run the publish
        if (posted) {
          if (!updated) {
            // still marked QUEUE, record the error so the missing-posts sweep
            // doesn't re-publish it
            try {
              await markUnconfirmed(err);
            } catch (e) {
              /**empty**/
            }
            return false;
          }

          // already marked published, a failed notification shouldn't abort
          // the rest of the flow
          break;
        }

        const handle = await handleActivityError(err, undefined, publishing);

        // Token refresh or an older replay decision.
        if (handle.type === 'retry') {
          continue;
        }

        // the activity timed out: the platform may still complete the publish
        // in the background, so never retry it
        if (handle.type === 'timeout' || handle.type === 'unconfirmed') {
          try {
            await markUnconfirmed(err);
          } catch (e) {
            /**empty**/
          }
          return false;
        }

        // for other errors, change state and inform the user if needed
        await changeState(postsList[0].id, 'ERROR', err, postsList);

        if (handle.type === 'stop') {
          return false;
        }

        // specific case for bad body errors
        if (handle.type === 'bad-body') {
          await inAppNotification(
            post.organizationId,
            `Error posting${i === 0 ? ' ' : ' comments '}on ${
              post.integration?.providerIdentifier
            } for ${post?.integration?.name}`,
            `An error occurred while posting${i === 0 ? ' ' : ' comments '}on ${
              post.integration?.providerIdentifier
            }${handle.message ? `: ${handle.message}` : ``}`,
            true,
            false,
            'fail'
          );
          return false;
        }
      }
    }

    // the platform gave no id for the post, there is nothing to comment on
    if (i === 0 && postsResults.length > before && !postsResults[0].postId) {
      break;
    }

    if (postsResults.length === before) {
      // all retries exhausted without success: record it, otherwise the post
      // stays in QUEUE with no error and the missing-posts sweep re-publishes
      // it. A retried publish may have run without reporting, so treat the
      // outcome as unknown.
      try {
        await markUnconfirmed('Could not publish after several attempts');
      } catch (e) {
        /**empty**/
      }
      return false;
    }
  }

  // A receiver may have accepted the webhook before the worker timed out.
  // Preserve the workflow queue and the commands in markerless histories.
  const protectWebhook = patched('post-v113-single-webhook');
  const deliver = protectWebhook
    ? proxyActivities<PostActivity>({
        startToCloseTimeout: '10 minute',
        retry: { maximumAttempts: 1 },
      }).sendWebhooks
    : sendWebhooks;
  try {
    await deliver(
      postsResults[0].postId || postsList[0].id,
      post.organizationId,
      post.integration.id
    );
  } catch (error) {
    // Webhooks are best effort. Publication is already confirmed.
    if (!protectWebhook || !(error instanceof ActivityFailure) || isCancellation(error)) {
      throw error;
    }
  }

  // load internal plugs like repost by other users
  const internalPlugsList = await internalPlugs(
    post.integration,
    JSON.parse(post.settings)
  );

  // load global plugs, like repost a post if it gets to a certain number of likes
  const globalPlugsList = (await globalPlugs(post.integration)).reduce(
    (all, current) => {
      for (let i = 1; i <= current.totalRuns; i++) {
        all.push({
          ...current,
          delay: current.delay * i,
        });
      }

      return all;
    },
    []
  );

  // Check if the post is repeatable
  const repeatPost = !post.intervalInDays
    ? []
    : [
        {
          type: 'repeat-post',
          delay:
            post.intervalInDays * 24 * 60 * 60 * 1000 -
            (new Date().getTime() - startTime.getTime()),
        },
      ];

  // Sort all the actions by delay, so we can process them in order
  const list = sortBy(
    [...internalPlugsList, ...globalPlugsList, ...repeatPost],
    'delay'
  );

  // process all the plugs in order, we are using while because in some cases we need to remove items from the list
  // Each delay is an offset from the same origin. Keep historical timers
  // intact when replaying a workflow that already entered this loop.
  const absoluteDelays = list.length > 0 && patched('post-v113-action-offsets');
  const origin = Date.now();
  while (list.length > 0) {
    // get the next to process
    const todo = list.shift();

    // wait for the delay
    const elapsed = absoluteDelays ? Date.now() - origin : 0;
    await sleep(Math.max(0, Number(todo.delay ?? 0) - elapsed));

    // Decide after waking so pending timers can adopt the safer policy.
    const protectPlug =
      (todo.type === 'internal-plug' || todo.type === 'global') &&
      patched('post-v113-single-plug');
    const actions = protectPlug
      ? proxyActivities<PostActivity>({
          taskQueue,
          startToCloseTimeout: '10 minute',
          retry: { maximumAttempts: 1 },
        })
      : { processInternalPlug, processPlug };

    // process internal plug
    if (todo.type === 'internal-plug') {
      for (const _ of iterate) {
        try {
          await actions.processInternalPlug({ ...todo, post: postsResults[0].postId });
        } catch (err) {
          if (protectPlug && isCancellation(err)) throw err;
          const handle = await handleActivityError(err, () =>
            getIntegrationById(organizationId, todo.integration)
          );

          if (protectPlug && handle.type !== 'retry') break;
          if (handle.type === 'stop' || handle.type === 'bad-body') {
            break;
          }

          continue;
        }
        break;
      }
    }

    // Only a confirmed negative threshold check should schedule another
    // check. A lost receipt could mean the action already published.
    if (todo.type === 'global') {
      const removeRemaining = () => {
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].plugId === todo.plugId && (!protectPlug || list[i].type === 'global')) {
            list.splice(i, 1);
          }
        }
      };
      for (const _ of iterate) {
        try {
          const processed = await actions.processPlug({
            ...todo,
            postId: postsResults[0].postId,
          });
          if (processed || (protectPlug && processed !== false)) removeRemaining();
        } catch (err) {
          if (protectPlug && isCancellation(err)) throw err;
          const handle = await handleActivityError(err);
          if (protectPlug && handle.type !== 'retry') {
            removeRemaining();
            break;
          }
          if (handle.type === 'stop' || handle.type === 'bad-body') break;
          continue;
        }
        break;
      }
    }

    // process repeat post in a new workflow, this is important so the other plugs can keep running
    if (todo.type === 'repeat-post') {
      await startChild(postWorkflowV113, {
        parentClosePolicy: 'ABANDON',
        args: [
          {
            taskQueue,
            postId,
            organizationId,
            postNow: true,
          },
        ],
        workflowId: `post_${post.id}_${makeId(10)}`,
        typedSearchAttributes: new TypedSearchAttributes([
          {
            key: postIdSearchParam,
            value: postId,
          },
        ]),
      });
    }
  }
}
