Release notes
=============

What changed in each version of the portal, newest first. Every page shows the version at the top
right and links it to these notes. On the hub, it reads ``server`` followed by the version number
(for example ``server 0.2.0``), which is the version that the hub's server reports. On the published
viewer, the top right shows the snapshot time instead; hover over it to see the version. Code for
each release is tagged in the repository
(`releases on GitHub <https://github.com/lhzn-io/biologger-portal/releases>`_).

.. _whats-new-0.5:

What's new in 0.5
-----------------

The 0.5 series begins with what changed from 0.4.4 (2026-11-30) to 0.5.0 (2026-12-02). Each item names the
release that brought it; the release sections below give every detail. Each later 0.5 release adds its highlights
here. The code changes are on GitHub:
`v0.4.4 to v0.5.0 <https://github.com/lhzn-io/biologger-portal/compare/v0.4.4...v0.5.0>`_ and
`v0.5.0 to v0.5.6 <https://github.com/lhzn-io/biologger-portal/compare/v0.5.0...v0.5.6>`_.

**Reading a track**

- **Light and moon** (0.4.4). The timeline and charts shade nautical twilight apart from night at the animal's
  position and time; a moon that is up tints the night silver, stronger when fuller, and the readout gives its lit
  fraction and elevation. See :doc:`viewer` ("Twilight and night shading", "Moonlight").
- **Water temperature** (0.4.4). The tag's own temperature, in the readout, a chart, a timeline series and a track
  color. See :doc:`viewer` ("Water temperature").
- **Thermoclines from the tag** (0.4.8). Each descent and ascent is a temperature profile; the depths where
  temperature falls fastest are drawn as upper and lower lines on the timeline and the depth chart, with each
  pass's profile (since 0.5.2, a click on its column in the temperature section) and translucent disks under the animal in the 3D view. On
  WHOI.001_20250827 the upper layer is at 15 to 29 m and the lower at 229 to 289 m. Since 0.5.6 each layer is
  labeled weak, moderate or strong by its steepest fall, and a pass with no layer gives the steepest fall it
  measured. See :doc:`viewer` ("Thermoclines").
- **The whole deployment's temperature section** (0.5.1). A chart with every pass of the animal as a
  column of measured temperatures and each pass's thermoclines marked, so how the layers move over a
  deployment reads at a glance. Layer lines now join only passes at most 12 hours apart. See
  :doc:`viewer` ("Thermoclines").
- **A time window for the charts** (0.5.2). Zoom the charts to an hour, six hours or a day, or drag
  out any stretch; a narrower window draws finer, down to every sample. The depth chart's square-root
  axis gives the upper 100 m room, and a pass's temperature profile opens from its column in the
  section. See :doc:`viewer` ("Time window").
- **The current as lines on the ocean model's own cells** (0.5.3). Where a NECOFS run carries the model's
  cells around the track, the 3D view draws the current as faint lines with moving marks instead of arrows.
  Lines start where the animal crosses each 25 m of depth, so a dive leaves a column of lines, each with the
  current at the moment the animal passed that depth; only those within an hour of the cursor are shown.
  Hovering over a line gives that current and SMAST's collection and file date (0.5.5); the key shows the
  color ramp for the seafloor under the animal (0.5.4). See :doc:`viewer` ("Current direction").
- **The temperature colors' middle** (0.4.8). A slider puts the color ramp's middle at a chosen temperature, so
  the track splits into cooler and warmer water at a glance.
- **The animal over the seafloor, and a north arrow** (0.4.4). Seafloor and height-above-seafloor series on the
  timeline; a compass in the 3D view.
- **Saved moments** (0.4.7). Save the moment at the cursor, with the view and camera, a title and a note; private
  until shared with named people or everyone with access; listed on the Moments page, marked on the timeline, and
  sent with an email button. Since 0.5.6 the Share with box suggests everyone who has signed in. See
  :doc:`viewer` ("Saved moments", "Sharing").
- **Display units** (0.5.5). Toggles at the top right of every page show speeds and lengths in m/s, kts or mph
  and temperatures in degrees C or F, kept in this browser; links, moments and the guide stay metric. See
  :doc:`viewer` ("Units").
- **A 3D view that turns about the track** (0.5.3, reworked in 0.5.6). The orbit point is always a point of the
  drawn track or the animal, never the seafloor; a crosshair marks it while the left button pans, and each
  wheel step is a set fraction of the distance to the track. See :doc:`viewer` ("The orbit point").
- **Controls and playback** (0.5.6). The Controls panel is six collapsible sections that fit over the 3D view;
  Play, Speed and Camera sit under the view, and *−30s* (or J) moves the animal 30 seconds of track back.
  See :doc:`viewer` ("Controls", "Playback").

**How a track was made**

- **A methods section with cautions** (0.4.6, extended in 0.4.7 and 0.4.8). Each track page ends with how its run
  was made: the record and fixes, the heading, the speed, the current and the placement, with the run's own
  numbers. Cautions come first: a large pinning turn or stretch, an unconverged current, a record that starts
  late, an end fix well after the record, a package move the run does not handle. Each links to the guide's account
  of its method. See :doc:`viewer` ("How this track was made").
- **A methods note per deployment** (0.4.8; easier to edit in 0.4.9). The team's note on how a deployment's tracks
  were made or will be improved, shown with the cautions. WHOI.002_20260626's says that SPOT positions during the
  deployment are expected.
- **Assumed speed** (0.4.4). A speed that never changes is labeled as assumed: the tags carry no speed sensor.
- **References** (0.5.3). The guide cites the methods it describes, listed under :doc:`references`.

**Deployments**

- **Two summer 2026 swordfish** (0.4.5), WHOI.002_20260626 and WHOI.001_20260728, not yet reviewed. WHOI.002's
  record is split where its package moved on 2026-07-03, each part with its own attachment angles (0.4.7); its
  record starts 57 h after release. WHOI.001_20260728's two package moves are not yet handled.
- **The overview shows reviewed tracks** (0.4.5), over the seafloor relief, with runs not yet reviewed drawn faint.

**Reliability**

- **Links keep working** (0.4.5). A link to a run that was replaced or retired opens its successor or the reviewed
  track, with a note.
- **Tracks of any length** (0.4.5). Tracks are stored one file per day.
- **Safer updates** (0.4.7). A browser is no longer left with blank pages while a new version spreads.
- **The 3D line keeps its end after zooming in** (0.4.8).
- **Known issue.** Seafloor depths and the 3D terrain are read up to about 1 km north or south of the track in
  the middle of a terrain crop; track positions are not affected (see 0.4.7).

.. _v0.5.6:

0.5.6 (2026-12-10)
------------------

- **The 3D view turns about the track.** The orbit point is always a point of the drawn track (this track or a
  compared one) or the animal, never the seafloor: the animal when it lies within 18% of the view's height of the
  view's middle, else the track point nearest the camera within 6% of the view's height. After a pan, a wheel zoom
  or Reset view it moves there once the view rests. A yellow crosshair marks it while the left button pans the view.
  Each wheel step is a set fraction of the distance to the nearest track point or the animal (at least 10 m): 2.7 m
  at 15 m from the animal, 25 m at 160 m. See :doc:`viewer` ("The orbit point").
- **Back 30 s.** *−30s*, left of Play, moves the animal 30 seconds of track back, playing or paused; held down it
  repeats, and J does the same from the keyboard. See :doc:`viewer` ("Playback").
- **Sharing with suggestions.** Share with is a row of address chips, and the box suggests everyone who has signed
  in. A share made to another of a person's addresses, where the hub has it on record, reaches the address they
  sign in with. The sharer's own address is left out, with a note. See :doc:`viewer` ("Sharing").
- **Thermocline strength.** Each layer is labeled weak (below 0.2 °C/m), moderate (0.2 to 0.5) or strong, in the
  depth chart's tooltip, the temperature section and the pass profile. A pass with no layer gives the steepest fall
  it measured: "no lower thermocline (steepest 0.09 °C/m at 111 m)". See :doc:`viewer` ("Thermoclines").
- **A compact Controls panel.** Six collapsible sections (Physics, View, Track color, Current, Overlays, Chart
  click) with short labels; a setting's full description is its hover title, and a book button opens its section of
  the guide. The panel no longer runs over the charts. Play, Speed and Camera moved to a row under the 3D view,
  Follow is a button beside "Zoom to animal", and the physics inspector shows by default. See :doc:`viewer`
  ("Controls").
- **The temperature section lines up with the other charts.** It shares their time axis, so a time sits at the
  same place as on the Depth chart above, and its text keeps its size at any window width.
- **A two-line source in the current-line tooltip.** The collection, then "pub. 2026-02-18, as-of 2026-12-07 15:01
  UTC", in place of one 72-character line.

.. _v0.5.5:

0.5.5 (2026-12-08)
------------------

- **Display units.** Two toggles at the top right of every page set speeds and lengths to m/s, kts or mph and
  temperatures to degrees C or F, for the readouts, hover tooltips, legends, charts, studio timeline, inspector and
  compare page. The choice is kept in this browser; links, saved moments, the Collect texts and the guide stay
  metric. See :doc:`viewer` ("Units").
- **A shorter current-line tooltip.** Hovering over a current line shows the time and depth where it starts, the
  model's horizontal and vertical current at that point of the track, the model's credit and where the values came
  from. A white ring marks that track point while the tooltip shows. See :doc:`viewer` ("Hover readout").
- **The current's source in SMAST's terms.** The tooltip's last line names SMAST's THREDDS collection, the day SMAST
  wrote the files and when they were retrieved: "Seaplan_33_Hindcast_v1, file written 2026-02-18, retrieved
  2026-12-07 15:01 UTC". The written date is the file's, not the model run's; SMAST rewrote the August 2022
  hindcast file on 2026-02-18. Fields exported before the collection was recorded show forcingkit's product id.
- **No mouse hint over the 3D view.** The browser showed the view's mouse controls whenever the pointer rested on it,
  screenshots included. They are now in the guide ("Moving the view"), opened by a book button beside the view's
  buttons.

.. _v0.5.4:

0.5.4 (2026-12-07)
------------------

- **One bar in the current key.** The key for the current lines and arrows showed two ramp bars, the table
  drawn over shallow seafloor above the one drawn over deep seafloor, which read as one ramp running dark to
  light and back. It now shows one bar, the table for the seafloor under the animal at the cursor (the light
  table deeper than 1,500 m), and swaps it as the animal crosses that depth. The arrows key gains the guide
  button, and :doc:`viewer` ("Current direction") explains the two tables.

.. _v0.5.3:

0.5.3 (2026-12-04)
------------------

- **The current as lines on the ocean model's own cells.** On NECOFS runs that carry ``current_field/``, the
  3D view draws the current as faint lines traced through the model's native triangles and sigma layers, with
  marks that move along them on a display clock where 1 m/s crosses the view in 20 s, playing or paused. The
  choice is under Controls ("Current: lines / arrows / off", ``flow=`` in the link); "Line length" runs each
  half of a line on through 1 or 2 more model cells (``reach=``), and "Move the marks" holds them still
  (``anim=0``). Runs without the model's cells keep the arrows. The 8 NECOFS runs on the hub carry them.
- **Lines at the track's depth crossings.** A line starts wherever the animal crosses a multiple of 25 m of
  depth, going down or up, and once an hour where it crosses none. A dive therefore leaves a column of lines,
  one per 25 m, each with the model's current when the animal passed that depth; on RED001_20220812's last
  ascent, from about 550 m at 11:13 UTC, the column shows the flow turning and slowing with depth. Only the
  lines within an hour of the cursor are drawn, and they follow it as the track plays.
- **Orbit about the track.** When the view is not following the animal, a right-button drag turns about the
  drawn track point nearest the middle of the view, on this track or a compared one, instead of a point on the
  terrain left by the last zoom. The view does not jump when the drag starts.
- **The hub serves the model's cells.** A run's ``current_field/`` is checked against its index when it lands,
  served beside the track, and copied into the published viewer.
- **References.** The guide cites the methods it describes, with a references page.

.. _v0.5.2:

0.5.2 (2026-12-02)
------------------

- **Depth chart on a square-root axis.** The upper 100 m, where the thermoclines are, now has room
  above a seafloor kilometers down; rules at 0, 25, 100, 250, 500 m and on to the seafloor. On
  WHOI.001_20260728 the upper layer's 13 to 33 m changes from pass to pass were under a pixel on the
  linear axis.
- **Thermocline colors.** Upper layer cyan and lower fuchsia on the timeline, the depth chart, the
  temperature profile and the temperature section (light gray before, close to the seafloor line).
  The 3D disks stay gray.
- **A pass's profile opens from the temperature section.** A click on a column moves the cursor to
  that pass and opens its temperature profile over the chart; Esc or a click elsewhere closes it.
  The separate *Temperature profile* chart, which showed the pass nearest the cursor without saying
  when in the deployment it was, is gone.
- **A time window for the charts.** A bar under the time track chooses the stretch the charts and the
  temperature section show (drag on it, or 1 h, 6 h, 1 day and Fit), Ctrl and the mouse wheel zoom
  over a chart, and a double-click resets. Each chart's 1,500 points spread over the window, so 6
  hours draws a point every 15 seconds instead of every 8 minutes. The window is in the link
  (``w=``). Shift with an arrow key on the time track jumps between passes, and each chart has a
  *taller* button.
- **A link to each chart.** A chain button at the top right of every chart copies a link to the
  page as shown, cursor, time window and camera included, that opens scrolled to that chart. On the
  temperature section the link also opens the pass whose profile is open (``pass=``), so one
  ascent can be shared directly.
- **Guide links as a book.** Links into this guide, on every page, are a small open-book button
  instead of the word *Guide*; hovering names the section. A pass profile's note is two lines and
  links to the method.

.. _v0.5.1:

0.5.1 (2026-12-02)
------------------

- **Temperature section.** Under the temperature profile, a new chart shows the whole deployment:
  each pass of the animal through the water as a column colored by the temperatures it measured,
  over only the depths it sampled, with each pass's upper and lower thermocline and its band, the
  animal's depth and the night shading. A click moves the cursor. On WHOI.001_20260728 it shows the
  upper layer between 13 and 33 m over 8.7 days and the animal at 10 to 25 m each night.
- **Partial passes.** Excursions from 15 m to 40 m and back now give an estimate of the upper layer's
  top part, drawn fainter on the section chart and not joined into the layer lines.
- **Layer lines join passes at most 12 hours apart** (24 before), so a dusk ascent and the next dawn
  descent are joined but the day between a dawn descent and a dusk ascent, when no pass measures the
  layer, is left empty.

.. _v0.5.0:

0.5.0 (2026-12-02)
------------------

- **A new minor version.** 0.5.0 marks the features added since 0.4.4, summarized in `What's new in 0.5`_. Its
  code is that of 0.4.9.

.. _v0.4.9:

0.4.9 (2026-12-02)
------------------

- **Longer notes are easier to edit.** On the hub's deployment page, the metadata editor gives
  ``notes`` and ``methods_note`` a box of four lines that wraps and can be enlarged, instead of a single line
  that scrolled a note of a few sentences out of sight. Both keep their line breaks when shown.

.. _v0.4.8:

0.4.8 (2026-12-02)
------------------

- **Thermoclines from the tag.** A track with water temperature now shows where temperature falls
  fastest with depth, from the animal's own descents and ascents (each one a temperature profile, like a
  CTD cast): dashed upper and lower thermocline lines on the studio timeline and the depth chart, a
  readout line, a *Temperature profile* chart for the pass nearest the cursor, and, under Controls,
  translucent disks 1 km across under the animal in the 3D view. On WHOI.001_20250827 the upper layer
  is at 15 to 29 m and the lower at 229 to 289 m. Nothing is fit to a model; the guide's
  `Thermoclines <viewer.html#thermoclines>`_ section gives the method, its thresholds and its limits.
- **The temperature colors' middle.** With the track colored by water temperature, *Set the middle*
  puts the color ramp's middle, where teal turns to yellow, at a chosen temperature, so the track splits
  into cooler and warmer water at a glance; the legend names it and the link keeps it. With
  thermoclines on, a dashed ring marks the depth where the water reaches that temperature.
- **The 3D track no longer loses its end when zooming in.** Close to the animal, the 3D view draws the
  half hour around the cursor through every sample. When a track had first been drawn from farther out,
  the extra points pushed the end of the line past the count the view drew first, and the last part of
  the track was not drawn: on WHOI.002_20260626's pinned track, about 40 hours after a cursor on July 3.
  A reload sometimes hid it. The line is now drawn whole at every distance.
- **A late record start, explained.** When the tag's record starts well after the release fix, the
  caution now says how the run handles the unrecorded time: dead reckoning starts from the release
  position as if the animal had stayed there, with how far it could have gone at the assumed speed, and
  pinning folds that movement into its turn and scale. A large pinning turn on such a run notes that part
  of it may come from the late start. On WHOI.002_20260626 the record starts 57 h after release; at 1 m/s
  the animal could have gone up to 206 km in that time. The guide's "Release and end-fix timing" says the
  same.
- **Package moves the run does not handle.** When the metadata sheet's notes say the package moved on
  the animal and the run fits one attachment angle to the whole record, a caution now says so first:
  the headings after each move are off by the change, and pinning's single turn and scale cannot undo
  an error that starts partway through. WHOI.001_20260728's pinned track (two moves noted; turned 164
  degrees, scaled by 0.60) shows it; a run split at the moves is not yet exported.
- **A methods note per deployment.** A new deployment field, ``methods_note``, holds the team's note on
  how the deployment's tracks were made or will be improved; its track pages show it with the cautions.
  It is edited on the hub's deployment page and audited like the other fields. WHOI.002_20260626's says
  that positions from its SPOT satellite tag during the deployment are expected, to tie dead reckoning
  and pinning to more than the release and end fixes.

.. _v0.4.7:

0.4.7 (2026-12-01)
------------------

- **Saved moments.** On the published viewer, a track page can save the moment at the cursor (the
  view, the time and the camera) with a title and a note. Moments are kept per person behind the same
  Access sign-in and are private until shared with named people or everyone with access. The Moments
  page lists your own and those shared with you; the studio timeline marks them; an email button
  drafts a message with the readout and the link. See :doc:`viewer` ("Saved moments").
- **biologger-sim's documentation** is its own site, ``https://biologger-sim.docs.lhzn.io/``, behind
  the same sign-in; the header's *Sim docs* link goes there, and old ``/docs/sim/`` links redirect.
- **How this track was made, continued.** Each caution and each step now links to the guide's account
  of its method (new sections: heading and package moves, speed through the water, pinning to the end
  fix, release and end-fix timing). For a run whose package moved on the animal, the heading step lists
  each mount with its start time and angles.
- **WHOI.002_20260626** shows its two-mount runs: the record is split where the package moved on
  2026-07-03 and each mount is fitted on its own (biologger-sim c8a2604). Its pinned track still has
  to be turned 180 degrees to reach the end fix, which its cautions say. Not yet reviewed.
- **Safer updates.** While a new version spreads, a browser could be sent the start page in place of
  one of its script files and keep it, leaving blank pages. Such a request now gets a not-found that
  is never cached, and a page whose script fails to load reloads once.
- **Known issue: seafloor placement.** The viewer reads each seafloor crop as if its rows were evenly
  spaced in latitude; they are evenly spaced in Web Mercator. Seafloor depths, the height above the
  seafloor and the 3D terrain are therefore read up to about 1 km north or south of the track position
  in the middle of a crop (774 m for WHOI.002's pinned track), and correctly at its north and south
  edges. Over flat bottom the effect is small; over a canyon wall it is not. Track positions are not
  affected. Every version so far has this; the fix is planned for the next release.

.. _v0.4.6:

0.4.6 (2026-12-01)
------------------

- **How this track was made.** Each track page ends with a section on how its run was made: the
  record and fixes, the heading, the speed through the water, the ocean current and the placement,
  with the numbers from the run's export record, beside the deployment's metadata-sheet notes.
  Cautions come first and the header counts them: a pinned track turned 45 degrees or more, or
  stretched or shrunk by a factor of 2 or more; an unfitted ODBA speed factor; an unconverged
  current; a record that starts after release; an end position fixed well after the record ends.
  See :doc:`viewer` ("How this track was made").
- **WHOI.002_20260626** shows its constant-speed runs again.

.. _v0.4.5:

0.4.5 (2026-12-01)
------------------

- **The overview shows reviewed tracks.** The landing map draws each deployment's reviewed track, with
  its relief cropped around the shared and reviewed tracks. A box adds the latest run of each
  deployment not yet reviewed, drawn faint and marked "not reviewed" in the table. The map frames the
  tracks it draws and fits the screen at any width. The Moon column gives a deployment's first and
  last nights when it lasted more than a day, and durations of a day or more read in days
  (8d 0h 35m). See :doc:`viewer` ("Overview").
- **Links keep working.** A link to a run that a re-export replaced opens its successor, as before; a
  link to a run whose name is gone opens the deployment's reviewed track (else a shared run, else the
  latest) with a note naming the linked run. An address that matches nothing shows a page that says
  so, with links to the overview and the deployments.
- **Two new deployments, not yet reviewed.** WHOI.002_20260626 and WHOI.001_20260728 (swordfish,
  summer 2026). WHOI.002's accelerometer started 57 hours after release, so its track begins at the
  release position 57 hours late and the pinned track stretches to make up the distance.
  WHOI.001_20260728's tag moved twice on the fish, which the single attachment angle used here does
  not follow, so its headings, and so its track, are unreliable until the moves are handled.
- **Tracks in day files.** Tracks are stored and published as one file per UTC day
  (``track-bundle-v2``), so a deployment of any length fits the host's 25 MiB per file, and sample
  times stay exact past half a year.
- **A faster compare page.** Ticking a run on or off adds or removes only its line; the pinned track
  keeps the animal.
- **Names in prompts.** On the hub, the box that adds the deployment and recovery teams' names to
  prompts moved from the header into the Collect tray's Ask panel.

.. _v0.4.4:

0.4.4 (2026-11-30)
------------------

- **Twilight and night.** The studio timeline and every chart on a track page shade nautical twilight
  (the sun 0.833 to 12 degrees below the horizon) apart from night, at the animal's position and time,
  with each edge at the sun's crossing to the second. The charts' shading is fainter than the
  timeline's. See :doc:`viewer` ("Twilight and night shading").
- **Moonlight.** Where the moon is up during twilight or night, the shading is tinted silver, stronger
  for a fuller moon. The readout and hover give the moon's lit fraction and elevation, the overview
  draws each deployment's nightly phase, and the studio timeline has a *moonlight* series. See
  :doc:`viewer` ("Moonlight").
- **Water temperature.** Tracks now carry the water temperature from the tag's sensor: in the readout
  and hover, a chart under the depth chart, a timeline series, and a track color. Every reviewed and
  shared track was re-exported with it (biologger-sim f874bc4); each ends where its predecessor did,
  and links to the old runs open the new ones. WHOI.003, WHOI.008 and WHOI.009 keep their first
  exports for now. See :doc:`viewer` ("Water temperature").
- **The animal over the seafloor.** The studio timeline has *seafloor* (on the depth scale) and *above
  seafloor* series.
- **Assumed speed.** A through-water speed that never changes is labeled *assumed speed*: the tags carry
  no speed sensor, so dead reckoning assumes one.
- **North arrow.** A compass in the 3D view turns with the camera.

.. _v0.4.3:

0.4.3 (2026-11-25)
------------------

- **Track detail up close.** The 3D view draws a track through about 6000 evenly spaced samples (one
  every 26 s on WHOI.001). Zoomed in until one of those stretches spans 6 pixels at the animal, it now
  draws the 15 minutes either side of the cursor through every sample, with ODBA and current colors per
  sample, so tight turns show as the tag recorded them. Each track decides from its own animal's
  distance, so comparison tracks far in the background keep the stride. See :doc:`viewer` ("Track
  detail").
- **Undersea names on the ocean models link.** "Ocean models here" opens longhorizon.blue with undersea
  feature names on, along with the page's usual overlays.

.. _v0.4.2:

0.4.2 (2026-11-25)
------------------

- **Ocean models at the cursor.** The track page (under the readout) and the comparison page (beside the
  time) link to the longhorizon.blue "Ocean models compared" page, which draws NECOFS and DOPPIO side by side.
  The link opens at the cursor's hour, at the page's depth level nearest the animal's, around the animal's
  position to within about 10 km. See :doc:`viewer` ("Ocean models here").

.. _v0.4.1:

0.4.1 (2026-11-25)
------------------

- **The first exports are retired.** The tracks exported on 2026-11-13 (named for the tag and ending in
  ``-postfacto``) carried no pipeline record. RED001, WHOI.001 and WHOI.006 now have their pinned track
  (``pin``) as the reviewed track, and a link to a retired ``-postfacto`` track opens the deployment's reviewed
  track and says which one it replaced. WHOI.003, WHOI.008 and WHOI.009 keep theirs: they have no other track.

.. _v0.4.0:

0.4.0 (2026-11-25)
------------------

Ocean current
^^^^^^^^^^^^^

- **Current arrows along the track**, on by default with the ODBA coloring. Each arrow is the mean current
  over a stretch of track, its head on the track and its tail upstream. Its color follows the standard currents
  ramp, and its length is fixed against speed (full length at 0.5 m/s), so arrows compare across tracks.
  Their spacing follows the zoom, so they show at every distance. The current chart adds a row of hourly
  arrows along its top. See :doc:`viewer` ("Current direction").
- **Vertical current.** Tracks exported with the model's vertical velocity (NECOFS) add a chart, "Vertical
  ocean current at the animal (cm/s, up positive)", and a line in the readouts. It is shown, not applied: the
  depth comes from the pressure sensor. Along RED001 it is about 0.1 cm/s at the median, against about 7 cm/s
  horizontally. See :doc:`currents`.
- **Arrows tilt with the vertical current**, exaggerated like the depth, so each lies along the water's path as
  drawn. "Tilt with the vertical current" under Controls turns it off, and the link keeps the choice. The arrow
  tooltip and the physics inspector's current arrow include the vertical part.
- **Each track names its ocean model.** A current-corrected track carries its model in its name
  (``pin_cur_necofs``, ``pin_cur_doppio``), and its charts, captions and data credits name and credit that
  model. A link to an older name (``pin_cur``, ``dr_cur``) opens that run while it exists, then its NECOFS
  successor.
- **How the current is applied**, in the guide: a plain account of the correction's passes, with a figure of
  RED001 pass by pass. See :doc:`currents` ("How the current enters a track").

Compare page
^^^^^^^^^^^^

- **Colors by ocean model.** Every track with a given model shares a color (NECOFS salmon, DOPPIO lime, HYCOM
  orange, any other lemon; lavender without a current), from ColorBrewer's Set3, so two models never share one.
  Current variants are ordered by model.
- **Dead reckoning is dashed**, in the 3D view, the distance chart and the legend, and hidden when the page
  opens; tick it to show it.

Track page
^^^^^^^^^^

- **Hover readout.** Resting the pointer on the track in the 3D view shows that sample's values; on a current
  arrow, the stretch it averages and its mean current. On by default; turn it off under Controls. See
  :doc:`viewer` ("Hover readout").

.. _v0.3.0:

0.3.0 (2026-11-24)
------------------

Tracks
^^^^^^

- **Links survive re-exports.** A link to a track names the run, and a re-export of that run keeps the link
  working: it opens the published run of that name, else a shared one, else the newest. A link to a run that a
  re-export replaced opens the new run and says which one it replaced.
- **Current correction that did not converge is marked.** The track page says so, with the pass count and the
  last pass's shift, and the compare page adds "(not converged)" to the track's label and its copied table text.
  No shared track is in that state today.

Pages and guide
^^^^^^^^^^^^^^^

- **Shorter page text.** Each page keeps a line or two and links to this guide for the rest; every chart's (i)
  note links to its section.
- **New guide pages**: :doc:`viewer` (track pages, charts, the physics inspector) and :doc:`hub` (the editor
  pages). The currents page describes how the current is sampled in passes along the placed track.
- The physics inspector's (i) panel is shorter and assumes no particular track method.

.. _v0.2.0:

0.2.0 (2026-11-19)
------------------

Physics inspector
^^^^^^^^^^^^^^^^^

The inset beside the 3D view (Physics, at its top right) now reads attitude directly.

- **Side** (the default) looks from the animal's right, so pitch reads against the level ring. **Behind**
  looks along the animal's heading, so roll reads against the ring. **Both** adds a second pane at right
  angles, pairing Behind with Side, or Side with the front.
- **Drag** on the inset to turn the view about the animal, and use the wheel to zoom. A drag turns Side or
  Behind off, and a **double-click** returns to Side. The inset always turns with the animal, and N on the
  ring marks north.
- **slip** draws the body's long axis and the direction of travel, with the angle of attack and the sideslip
  between them.
- A new violet **vert** arrow shows the vertical speed from the depth record, up positive. Dead reckoning's
  set speed (1 m/s on most tracks) is horizontal only, so this arrow is the measured vertical part of the
  motion.
- Arrows are thin lines with their values beside the tips. The legend is shorter (swim, current, ground,
  vert, dynamic, gravity), and the readout is roll, pitch and yaw (``r p y``). Tracks pinned to their end
  fix add the heading on the map. The (i) button explains every label.
- **2x** doubles the inset.

Track page
^^^^^^^^^^

- **Double-click the track** in the 3D view to move the time, and the animal, to that point.
- In **Studio** and full screen, a **timeline strip** at the bottom left shows the series you pick (depth, pitch,
  roll, VeDBA, ODBA, speeds, dynamic acceleration) over the whole track, with night shaded and the fixes marked.
  Click or drag on it to move the time; the arrow keys step (Shift for larger steps).
- **Roll by depth** shows, beside each row, how much of the time the animal spent in that depth band.
- Numbers use one style: whole meters and degrees, speeds to 0.01 m/s, accelerations to 0.1 m/s². Distances from
  the start fix are in meters, and the heading reads 0 to 360 degrees.

.. _v0.1.0:

0.1.0 (2026-11-18)
------------------

The first release shared with the team.

- **Deployments**: the catalog with its map, each deployment's files and validation, and the metadata sheet.
- **Track viewer**: each reconstructed track on a map and in 3D over fused bathymetry, with the animal drawn by its
  species model; playback with chase and orbit cameras, studio and full screen; charts of depth, attitude, ODBA,
  roll by time and depth, and the applied ocean current, which you can click or scrub to move the view.
- **Compare** a deployment's reconstructions (dead reckoning, pinned to the end fix, with and without the ocean
  current) side by side.
- **Physics inspector**: the animal's attitude with its velocities and accelerations.
- **Collect, then ask your AI**: gather views and copy them with a prompt into the assistant you use.
- The **published viewer** for the team, and these guides at ``/docs``.
