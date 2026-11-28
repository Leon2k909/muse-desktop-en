## Verification and testing policy
- Delivery bar: the change only needs to compile or build successfully. A full test run or complete regression is not required.
- Do only the minimal verification directly related to the change (launch the app, check the target page or endpoint). Do not re-run unrelated tests.
- Do not add test cases or widen the test scope unless the user explicitly asks.
- Do not block delivery because tests are missing or coverage is low.
- Do not modify the existing CI configuration.

## Disk cleanup
- After delivering each task, clean up: delete build artifacts under target that are no longer needed, and any temporary test directories under .runtime created by this task.
- Before cleaning, make sure no process is holding the target files; if a program is running, stop it first.
- During development, keep incremental caches that will be reused; clean up only at the end of the task.
- After cleanup, report how much space was freed; if the directory is still over 5GB, explain where the remaining usage comes from.
