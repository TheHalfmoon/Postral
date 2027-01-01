# Support for a failed publication

## Workspace owner

In **Publishing history**, open **Get help with this attempt**. Download the report and send it to the authorized support operator through your approved private channel. It contains the attempt reference, delivery and support status, and timestamps. Never send passwords, access tokens, post text or media. Downloading a report does not contact support.

Refresh history to check progress. For a blocked or rejected attempt under review, discuss the proposed next step with the operator. If you agree to keep the attempt on hold and check the provider account before posting again, select **Record my agreement**. Support can check the recorded reply. **Download my reply** creates an optional copy for your approved private channel. If confirmation fails, refresh history and check the case. Repeating the same agreement while the case is under review is safe. Otherwise keep the case open and discuss alternatives. Closure leaves the original delivery outcome unchanged. An uncertain or restored attempt needs provider reconciliation before any further action.

## مالك مساحة العمل

في سجل النشر، اختر **طلب المساعدة بشأن هذه المحاولة**. نزّل التقرير وأرسله عبر القناة الخاصة المعتمدة إلى مسؤول الدعم المخوّل. يحتوي التقرير على المرجع وحالة المحاولة والدعم والتوقيتات. لا تشارك كلمات المرور أو رموز الدخول أو محتوى المنشور أو وسائطه. التنزيل لا يرسل التقرير تلقائيًا.

حدّث السجل لمتابعة الحالة. إذا كانت المحاولة المرفوضة أو الممنوعة قيد المراجعة، ناقش الخطوة التالية مع الدعم. إذا وافقت على إبقاء المحاولة معلّقة والتحقق من حساب المزوّد قبل النشر مجددًا، اختر **تسجيل موافقتي**. يمكن للدعم التحقق من الموافقة المسجّلة. اختر **تنزيل ردّي** للحصول على نسخة لمشاركتها عبر القناة الخاصة. إذا تعذّر التأكيد، حدّث السجل وتحقّق من الحالة. يمكنك تكرار تسجيل الموافقة أثناء المراجعة بأمان. وإلا فأبقِ الحالة مفتوحة وناقش البدائل. إغلاق حالة الدعم لا يغيّر نتيجة النشر. إذا كانت النتيجة غير مؤكدة أو استُعيدت المحاولة من نسخة احتياطية، فتحقّق منها مع المزوّد قبل اتخاذ أي إجراء.

## Operator drill

1. Verify the sender's identity and workspace authority through the approved private channel. Match the report reference, scheduled time and status to the diagnosis. Escalate discrepancies to the on-call operator without authorizing a retry.
2. Open the case and start review. Communicate the disposition to the owner. For an uncertain or restored attempt, follow the [reconciliation procedure](operations.md#publishing-and-incident-response).
3. For a rejection or block, confirm the owner's reply through the same authenticated channel. Verify the reference, status and agreed action. A downloaded file alone cannot prove authorship. Select **Check for reply**. A confirmed closure requires a recorded workspace owner agreement from someone other than the closing operator. If the case can be resolved without a reply, document the reason privately and use **Close without confirmed agreement**. Never describe that outcome as customer agreement. Confirm that the owner sees closure and the unchanged outcome.
4. Log the handoff, recipient, timestamps and outcome privately. Escalate unresolved cases and suspected cross-tenant disclosure under the [operator procedure](operations.md#keep-the-owner-informed).

The isolated browser rehearsal transfers a synthetic report and reply in memory between distinct owner and operator sessions. The application persists the fixed agreement in the audit log with the case identifier, owner identifier, organization and timestamp. The rehearsal verifies opening, review, one agreement despite repeated requests, closure, revocation and unchanged delivery. A reply cannot authorize a retry. It cannot demonstrate a staffed channel, authenticated external correspondence or response times. CG29 still needs a staffed handoff and resolution drill.
