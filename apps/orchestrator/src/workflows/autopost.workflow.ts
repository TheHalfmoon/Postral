import {
  condition,
  defineSignal,
  setHandler,
  continueAsNew,
  patched,
  proxyActivities,
  sleep,
  workflowInfo,
} from '@temporalio/workflow';
import { AutopostActivity } from '@postral/orchestrator/activities/autopost.activity';

const { autoPost } = proxyActivities<AutopostActivity>({
  startToCloseTimeout: '10 minute',
  taskQueue: 'main',
  retry: {
    maximumAttempts: 3,
    backoffCoefficient: 1,
    initialInterval: '2 minutes',
  },
});

const setFeedInterval = defineSignal<[number]>('setFeedInterval');

export async function autoPostWorkflow({
  id,
  immediately,
  intervalMinutes = 60,
}: {
  intervalMinutes?: number;
  id: string;
  immediately: boolean;
}) {
  // Older runs have no interval argument. A signal changes only the next
  // timer, never the in-flight fetch or its last-seen cursor.
  setHandler(setFeedInterval, (minutes) => {
    if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440) {
      intervalMinutes = minutes;
    }
  });
  let loops = 0;
  while (true) {
    try {
      if (immediately) {
        await autoPost(id);
      }
    } catch (err) {}
    immediately = true;
    if (patched('feed-interval-v1')) {
      while (true) {
        const minutes = intervalMinutes;
        // A changed interval cancels the old timer. Identical edits do not
        // postpone the next poll, even if delivered more than once.
        if (!(await condition(() => minutes !== intervalMinutes, minutes * 60000))) break;
      }
    } else {
      await sleep(3600000);
    }

    // Keep the history small, runs started before this patch continue-as-new on their first live loop
    if (
      patched('autopost-continue-as-new') &&
      (++loops >= 24 || workflowInfo().historyLength > 1000)
    ) {
      return await continueAsNew<typeof autoPostWorkflow>({
        id,
        immediately: true,
        intervalMinutes,
      });
    }
  }
}
