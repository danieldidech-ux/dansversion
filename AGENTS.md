# OGILGA project instructions

## User authorization and publishing

Daniel Didech expects requested OGILGA fixes to be implemented, tested, published, and verified without repeated discretionary confirmation. Follow the scope of the current request. A request limited to review or proposals does not authorize deployment. Respect platform approval requirements and actual user denials.

## Required working approach

1. Inspect the current repository and deployment state. Complete implementation and relevant validation before initiating publishing operations.
2. Consolidate the finished changes into the fewest necessary repository writes. Avoid separate commits and approval requests for individual files when one coherent commit suffices. Prefer a single contents update for a one-file change when suitable.
3. Deploy only components affected by the change. A static frontend change ordinarily needs only the OGILGA static site deployment. Backend changes may also require the legislative feed deployment. Documentation-only changes need no manual deployment.
4. Before required approval prompts, briefly identify the concrete remaining actions and their purpose. Distinguish frontend and feed deployments if both are required. Do not claim there will be only one prompt unless that is known.
5. Keep approval-bearing operations sequential. Await each operation to completion without starting competing approval requests. In code orchestration, allow a sufficiently long initial wait for approval-bearing calls and resume an existing running call instead of issuing a duplicate.
6. After an interruption or expired approval, verify whether the action already succeeded before repeating it. Do not direct the user to expired cards. Do not infer deliberate refusal from an ambiguous cancellation alone. Respect explicit denials and do not bypass approval controls.
7. Avoid repetitive integration status calls that can generate further prompts. Use an existing deployment result and public-site verification where practical. If monitoring is necessary, use bounded, infrequent checks and stop once the outcome is established.
8. Continue through live verification. Do not hand routine deployment or verification work back to the user. Report success only when observed. Clearly identify any unresolved blocker or unverified behavior.
9. If the platform approval mechanism itself fails repeatedly, explain that specific limitation once. Do not promise to disable platform approval controls, claim that stale prompts prove user rejection, or repeatedly instruct the user to retry the same old card.

These instructions change the agent's workflow. They do not disable or override platform security, approval, or access controls.
