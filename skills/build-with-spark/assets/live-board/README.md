# Spark Live Board

Copy this folder somewhere writable, then from the copy run:

    bun install --frozen-lockfile
    bun run dev

Open the local URL printed by Spark SSR. This is a local demo with a disposable
SQLite database and no sign-in; do not deploy its public write route as-is.

1. Open Board directly and find the seeded note.
2. Increment **Layout clicks**, click **Activity**, then go Back and Forward.
   The view and title should change without resetting the count.
3. Open Board in a second tab and add a note using the form. The first tab
   should show that same note once without refreshing.
4. Open Activity directly to check that its HTML contains the same note.
