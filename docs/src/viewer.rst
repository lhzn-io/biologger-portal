Reading the viewer
==================

The viewer's pages keep their text short and link here. This page explains what each part shows and
how it is made. The method behind the tracks is in the biologger-sim documentation
(`Tracks and ocean currents <https://biologger-sim.docs.lhzn.io/tracks.html>`_).

Overview
--------

The landing page draws one track per deployment on one map: the reviewed track, the one an editor chose
for the deployment (:src:`web/src/routes/Overview.tsx`). The map frames the tracks it draws, 0.1 degree
around them, and fits the screen. The relief under it is cropped around the shared and reviewed tracks
only, so a run nobody has reviewed yet does not widen it.

Deployments with no reviewed track yet are left off the map. When there are any, a box above the
table, *Show deployments not yet reviewed*, adds each one's most recent run, drawn faint and marked "not
reviewed" in the table; the box is kept in the page's link (``?unreviewed=1``). The map widens to take
them in; such a run can reach past the relief, where it is drawn over the plain background. The published viewer has only the runs shared
there, so it shows the box only for a deployment shared without a reviewed track.

The table's *Track* column names each run's variant (``pin``, ``pin_cur_necofs``). *Track variants*, under
the table, says in one line which methods each variant on the site includes. The variant's name there, and the
book beside a run, open its section of biologger-sim's documentation
(`Track variants <https://biologger-sim.docs.lhzn.io/variants.html>`_). The same book is beside each run
on the deployment and compare pages (:src:`web/src/lib/variants.ts`).

.. _units:

Units
-----

Two toggles at the top right of every page set the display units: ``m/s | kts | mph`` and ``°C | °F``. The
first sets speeds and lengths together: m/s with meters, kilometers and cm/s for the vertical current; kts
with knots, feet, nautical miles and feet per hour; mph with miles per hour, feet, miles and feet per hour.
They apply to the cursor readout, the 3D view's hover, the legends, the charts, the studio timeline, the
physics inspector's speeds and the compare page. The choice is kept in this browser only; links, saved
moments, the Collect texts and the reconstruction notes stay metric, as does this guide.

Track pages
-----------

A track page shows one reconstruction of a deployment: the readout at the cursor, the 3D view, and
the charts along the track (:src:`web/src/routes/TrackPage.tsx`).

**What a track is.** Only the start and end fixes are measured positions. Every position between them
is reconstructed by the track model named in the header (``dead_reckoning``, ``fix_pinned`` or
``fix_interpolation``), not observed. The seafloor depths in the readout and the charts are read from
the fused DEM (digital elevation model) at the reconstructed position, so they are only as good as
the position. In this release they are also read up to about 1 km north or south of that position
(see :ref:`v0.4.7`).

**The header** gives the track model, the sample count and rate, and the run ID. It adds:

- "uncommitted simulator changes" when the exporting biologger-sim checkout had uncommitted changes
  (``sim_git_dirty``), so the commit alone does not reproduce the track;
- "replacing <run>" when the link named an older run that a re-export has replaced (links resolve by
  run name);
- a note naming the linked run when nothing of its name is left (every run of that name retired): the
  page then shows the deployment's reviewed track, else a shared run, else its most recent run, so a
  link to a deployment that has a track always opens one. A deployment that is not there, or has no
  tracks, gets a "not found" page with links to the overview and the list of deployments;
- a warning when the current correction did not converge (see
  `How the current enters a track <currents.html#how-the-current-enters-a-track>`_).

.. _moving-the-view:

**Moving the view.** Drag to pan, right-drag (or drag with two fingers) to orbit, and use the wheel to
zoom; click the view, then W, A, S and D move it. The book button left of "Zoom to animal" over the 3D
view links here. *Follow*, beside it, keeps the view on the animal as the cursor moves: the view orbits it,
drag to circle and use the wheel to zoom; the button is outlined while on, and the link keeps it
(``follow=1``).

**The orbit point.** The view turns about a point of the drawn track (this track or a compared one) or the
animal, never the seafloor: the animal when it is near the middle of the view (within 18% of the view's
height), and otherwise, of the track points within 6% of the view's height from the middle, the one nearest
the camera, so a far stretch of track behind the middle on screen does not win over a near one beside it.
While you pan with the left button, a yellow crosshair marks that point, and it moves along the track as the
view slides; when the view comes to rest, the orbit point moves there, and the view does not move. Each
wheel step moves the camera a set fraction of its distance to the nearest track point or the animal, taken
as at least 10 m, so the zoom slows as the camera nears the track.

**Controls.** The Controls button over the 3D view opens its settings in six sections: Physics, View, Track
color, Current, Overlays and Chart click. A closed section shows its current setting; which sections are open is
kept in this browser. Short labels carry the settings; resting the pointer on one gives its full description, and
a book button opens the guide's section on it. The panel stays inside the view and scrolls when it is taller.

**Playback.** Play, Speed and Camera sit under the 3D view, and at its bottom left in studio or full screen.
*−30s*, left of Play, moves the animal 30 seconds of track back, playing or paused; held down, it
keeps stepping back four times a second, and J does the same from the keyboard (not while typing in
a box). Speed is seconds of track per second of playback (1x is real time). Type a speed from
0.1 to 86400 and press Enter, or step with the buttons or the up and down arrow keys. The camera
setting applies while the track plays: Chase follows from behind and turns with the animal; Orbit
stays on the animal at the angle you set (drag, or click the view and use A and D to turn, W and S to
tilt, Q and E to zoom). When the view is not following the animal, a right-button drag turns the view
about the orbit point described above; the view does not jump when the drag starts. With no track in view
it turns about the track point nearest the line of sight.

**Ocean models here.** The link under the readout opens the "Ocean models compared" page on
longhorizon.blue in a new tab, with NECOFS and DOPPIO side by side at the cursor's hour, at the
page's depth level nearest the animal's (surface, 10, 25, 50, 100, 200 or 500 m), with undersea
feature names on, in a box of about 70 by 65 km around the animal. The box is centered to 0.1
degree, so the link gives the position only to within about 10 km. The comparison page has the same
link for the selected track. The fields there are the full model grids at that hour; the track used
the current at the animal's own position and depth, interpolated in time (see
`How the current enters a track
<currents.html#how-the-current-enters-a-track>`_).

**Terrain.** The first view of a track can take up to a minute while the hub fetches its
topobathymetry; later views are cached.

**Track detail.** The 3D view draws a track through about 6000 evenly spaced samples, one every 26 s
for a 44-hour record at 1 Hz, which turns a minute of tight turning into a few straight chords. Zoomed
in until the path over one of those stretches spans 6 pixels at the animal, the view draws the 15
minutes either side of the cursor through every sample, and keeps that stretch centered on the animal
as it plays. ODBA and current colors there are per sample rather than per stretch. Each track on the
page decides for itself from where its own animal is, so a reconstruction far behind the one in front
keeps its stride
(:src:`web/src/viewer/detail.ts`).

**North arrow.** The compass in the 3D view's top right corner turns with the camera: its red arrow
points to north as the view shows it, up the screen when the camera looks north. Looking down from
above it is true north on a chart; looking level, the angle between the arrow and up is the bearing
the camera looks toward.

**Studio timeline.** In the studio and full-screen views, a strip along the bottom draws the chosen
series over the whole track (each column is the range over its stretch of time); click or drag on it
to move the cursor. The shading marks nautical twilight (lighter) and night (darker) at the animal's
position (see `Twilight and night shading`_). *Seafloor* is the DEM's depth under the track and, shown with
*depth*, shares its scale, so the gap between them is the animal's height off the bottom; *above
seafloor* plots that height directly. Both are only as good as the reconstructed position. The tags
carry no speed sensor: dead reckoning moves the animal at a constant speed through the water (1.0
m/s unless the export set another), which the strip labels *assumed speed*
(:src:`web/src/viewer/strip.ts`).

**Water temperature and the moon.** Where a track carries the water temperature, it is in the
readout, the hover readout, a chart under the depth chart, the studio timeline and the track colors;
the moon's phase and elevation are in the readout and hover, and moonlit nights are tinted on the
timeline and the charts. How both are made is under `Water temperature`_ and `Moonlight`_ below. Where a
track carries light, the level is in the readout, a chart and the timeline (see `Light level`_).

How this track was made
-----------------------

Each track page ends with a section that says how its run was made, read from the run's own export
record (biologger-sim's pipeline steps and metrics in ``track.json``) and the deployment's metadata
sheet (:src:`web/src/viewer/methods.ts`):

- **Record**: samples, rate and time span, and the release and end fixes.
- **Heading**: from the magnetometer, tilt-compensated with the accelerometer, with one attachment
  angle (the tag's pitch and roll on the animal) fitted over the whole record; or, for a tag without
  a magnetometer, the bearing between the fixes.
- **Speed through the water**: the assumed constant speed, or ODBA times a factor, and whether pitch
  reduces its horizontal part.
- **Depth**: interpolated between the sensor's readings, or estimated from pitch and the readings.
  Runs exported before biologger-sim recorded this step have no such line; their depth is
  interpolated.
- **Ocean current**: none, or the model whose current was added, how far it carried the animal by
  the end, and whether the sampling passes converged.
- **Placement**: unpinned dead reckoning and how far it ends from the end fix; or, for a pinned
  track, how far the dead reckoning missed the end fix and the turn and scale that pinning applied
  (with the speed that scale implies); or the fix-to-fix line.
- **From the metadata sheet**: the package placement, attachment and orientation, and the sheet's
  notes as entered.

**Cautions** are raised from the numbers and listed first, and the header says how many there are:

- pinning turned the track by 45 degrees or more (the dead-reckoned headings point well away from
  where the animal went, so positions between the fixes are unreliable);
- pinning stretched or shrank the track by a factor of 2 or more;
- the speed is ODBA-scaled with an unfitted factor;
- the current correction did not converge;
- the tag's record starts more than 30 minutes after the release fix (the track begins at the release
  position at the first sample);
- the end position was fixed more than 30 minutes before or after the record ends (``time_location_utc``
  on the sheet), so drift in between is folded into the pinned track;
- the metadata sheet's notes say the package moved on the animal, and the run fits one attachment
  angle to the whole record (no per-mount ``orientation`` step);
- any note written into the run at export (``provenance.notes``);
- the deployment's ``methods_note``: the team's note on how its tracks were made or will be improved,
  such as fixes expected but not yet in. Editors set it on the hub's deployment page (People and
  notes); each change is recorded in the deployment's audit trail.

The section shows the sheet's notes as entered. It acts on one kind: a note that the package moved
(it looks for "package" or "tag" followed by "moved", "moving", "slipped" or "shifted"), on a run
that fits one attachment angle to the whole record, raises the package-move caution above. Each caution and each step links to the part of this guide
that explains its method, below. The Collect tray copies the section as text.

Heading and package moves
~~~~~~~~~~~~~~~~~~~~~~~~~

The heading comes from the tag's magnetometer, tilt-compensated with its accelerometer
:cite:p:`caruso2000`. To turn the
tag's axes into the animal's, biologger-sim fits the package's position on the animal from the record:
the attachment pitch and roll, and the tag's yaw on the animal. Runs without an ``orientation`` step
use one position for the whole record, so when the package moved on the animal, the headings after
the move are off by the change and dead reckoning runs in the wrong direction.
Pinning cannot repair that: it turns and scales the whole track at once, so a heading error that
starts partway through stays in the shape between the fixes, and a large pinning turn on such a run
comes partly from the move. Runs with an ``orientation`` step split the record at each move and fit each mount separately; the
methods section lists the mounts with their start times and angles. The yaw is fitted by matching the
tag's pitch to the depth sensor's climb rate, the attachment calibration of :cite:t:`kawatsu2010`;
:cite:t:`cade2021` handle tag slips on whales the same way, one tag-to-animal frame per stretch of
record. A move found in the record but
not listed in the metadata sheet, or the reverse, is worth checking against the tag's raw
accelerometer.

Speed through the water
~~~~~~~~~~~~~~~~~~~~~~~

The tags carry no speed sensor. Dead reckoning moves the animal at an assumed constant speed through
the water, 1.0 m/s unless the export set another. Distances along a dead-reckoned track therefore scale
with that assumption. ODBA-scaled speed (ODBA times a factor) is available in biologger-sim but is not
used for shared runs: a depth-rate check on six deployments (forward speed from the climb rate and pitch
on steep stretches, as :cite:t:`miller2004` measured it in sperm whales) gave 0.6 to 1.0 m/s, nearly
independent of ODBA. ODBA follows speed in most species tested, but its slope differs between animals
and with how the tag is calibrated and placed :cite:p:`bidder2012,garde2022`.

Depth between readings
~~~~~~~~~~~~~~~~~~~~~~

The depth sensor reads about once a second, in steps of up to 1 m, while pitch is measured many
times a second. Most runs interpolate depth between the readings and average it over 5 s, so a dive
shows in depth a few seconds after the animal noses down. The ``pin_pitch_depth`` and
``pin_pitch_3d`` runs estimate depth from pitch as well: swim speed times the sine of pitch
predicts depth between readings, and each reading corrects it. In ``pin_pitch_3d``, pitch also reduces the
horizontal speed (`Track variants <https://biologger-sim.docs.lhzn.io/variants.html>`_).

Pinning to the end fix
~~~~~~~~~~~~~~~~~~~~~~

Dead reckoning from the release fix drifts away from the truth, and by the end it misses the end fix,
by tens to hundreds of kilometers over days :cite:p:`wilson2007`. Pinning is the one-interval case of
the verified position correction of :cite:t:`gunner2021a`, which corrects between each pair of
known positions. A pinned track (``fix_pinned``) turns the whole
dead-reckoned track about the release point and scales it, so it ends exactly on the end fix. Both
fixes are then right, and the path between them keeps the dead-reckoned shape. A small turn and a
scale near 1 mean the headings and the assumed speed roughly agree with the fixes. A large turn (45
degrees or more) means the dead-reckoned headings point well away from where the animal went, as when
a package moved on the animal or a sensor sign is wrong, so positions between the fixes are unreliable
even though both ends are right. A large scale (a factor of 2 or more) means the assumed speed, the
headings or the current are off by about that factor. An unpinned track (``dead_reckoning``) is drawn
dashed and shows how far the dead reckoning missed.

Release and end-fix timing
~~~~~~~~~~~~~~~~~~~~~~~~~~

The release fix is where and when the animal was let go; the end fix is the position after the tag
came off (a satellite fix of the floating package). When the tag's record starts after release, no
sensor data covers the time in between. Dead reckoning starts from the release position at the
record's first sample, as if the animal had stayed at the release point until then. An unpinned track
is then offset by wherever the animal went in that time, and its miss at the end fix includes that
offset. A pinned track is turned and scaled about the release point to reach the end fix, so the
unrecorded movement is folded into the turn and the scale: on such a run a large turn may come partly
from the missing start rather than from the headings, and the track's start is not where the animal
was when the record began. When the end position was fixed some time after the record ends, the package drifted in
between, and pinning folds that drift into the track.

Tags without a magnetometer
---------------------------

A tag that recorded no magnetometer has no heading, so biologger-sim cannot dead-reckon it, with or
without the ocean current. It places the track by interpolating between the start and end fixes
(``fix_interpolation``), and the deployment page shows no comparison. On its track page the heading
in the readout is the bearing between the fixes, labeled "fix bearing; no magnetometer".

Charts
------

The charts share the track's timeline: click or drag across any chart to move the cursor. The (i)
button on a chart gives a one-line reading; the details are below. Each chart is shaded faintly for
nautical twilight (lighter) and night (darker) at the animal's position, as on the studio timeline
(see `Twilight and night shading`_).

Time window
~~~~~~~~~~~

The charts and the temperature section show one time window, the whole track unless you choose a
shorter one. Each chart draws 1,500 points over its window, so a narrower window draws finer: about
one point every 8 minutes over a 9-day track, every 15 seconds over 6 hours, and every sample (1 Hz)
under about 25 minutes. Nothing more is downloaded.

- **The bar** under the time track shows the animal's depth over the whole track and the window as a
  box. Drag across the bar to choose a window; drag the box to move it and its edges to resize it.
  A click outside the box moves it there. The charts redraw when the drag ends.
- **1 h, 6 h, 1 day** set a window of that length around the cursor; **Fit** shows the whole track.
- **Ctrl and the mouse wheel** over a chart (or a trackpad pinch) zoom around the pointer; a plain
  wheel still scrolls the page. A double-click on a chart shows the whole track again.
- When the cursor leaves the window (playback, the time track, a pass jump), the window moves with
  it and keeps its length.
- The window is in the page's link (``w=``), so a shared link opens on the same stretch.
- On the time track, the arrow keys step one sample; Shift with an arrow jumps to the previous or
  next pass through the water (see `Thermoclines`_).
- **taller**, beside a chart's title, makes that chart twice as tall; the browser remembers it.
- **The chain button** at the top right of every chart copies a link to the page as you see it (the cursor,
  the time window, the 3D camera and, on the temperature section, the open pass's profile) that
  opens scrolled to that chart. To share one ascent, open its profile on the temperature section,
  then press the section's chain button. The open pass is in the link as ``pass=`` (its start, UTC).

The charts label their time axis at midnight only, so a window inside one day has no time labels;
the bar's label gives the window, and hovering over a chart gives the time at the pointer.

Roll angle
~~~~~~~~~~

How far the fish is tipped onto its side: 0 is upright, above zero right side down (+90 on its right
side), below zero left side down. For each drawn interval, each side gets its own median line and
10 to 90 percent range, counting only rolls past 20 degrees (nearer upright counts to neither side).
A single signed median of both sides would fall between two humps and read as upright, so the sides
are kept apart. A side's line is faint where it holds under 25 percent of the interval. Hover for
each side's share of the interval. The summary gives the share of the whole record spent right side
down and left side down. Roll is the accelerometer's static (gravity) roll, smoothed over about 2 to
3 s by the simulator: posture, not tailbeat.

Cumulative roll
~~~~~~~~~~~~~~~

The running total of roll, in turns. A fish that spins climbs past the whole-turn rules; one that
rocks stays in a band. A turn counts when the total passes 360 degrees (plus 30 degrees for the first
turn in a direction). The rug marks each turn, pink right side down and blue the other way.

Roll cannot be trusted where pitch is beyond 65 degrees (roll is undefined near vertical), where it
jumps more than 135 degrees in one sample, or across a gap. The total holds through each such
stretch, then resumes by the shortest rotation to the next good sample, so no turn is counted inside
one; the turns registered inside are set aside. The dashed line and gray band mark these bridges.
What the fish did inside a bridge is unknown, and the change across it can be wrong by up to half a
turn near vertical (more across a gap). Any such error carries into the rest of the line as an
offset, so read the level after a bridge as uncertain, and the rocking and climbing within good
stretches as sound.

When the export has no native-rate roll columns, the viewer unwraps the bundle's roll itself. That roll
is smoothed over about 2 to 3 s, so turns faster than about 0.3 revolutions per second are smoothed
away and spinning is under-reported. Exports with the native-rate columns are unwrapped by the
exporter at the tag's rate.

Roll by depth
~~~~~~~~~~~~~

Roll per depth band, with day and night on their own rows (day is the sun above the horizon at the
fish's position). Left side down is drawn to the left, right side down to the right. The center
gives the share of the band's time within 20 degrees of upright (shaded). For each side: the dot is
the median, the bar the middle half of the rolls past 20 degrees, and the figure the share of the
band's time on that side. Bars are fainter for small shares, and rows paler with under 10 minutes of
data; bands with under a minute are left out. On the right, the time in each row as a share of all
the time summarized, so each row's statistics can be weighed by how much data they stand on.

The ocean current chart is described with the other current displays
(`The current on a track page <currents.html#the-current-on-a-track-page>`_).

Twilight and night shading
--------------------------

The studio timeline and the charts shade the light over the animal, computed for each track from the
sun's position; no times are fixed in the code (:src:`web/src/viewer/strip.ts`).

**Definitions.** The bands follow the sun's elevation, the angle of its center above the horizon:

- *Day*: from sunrise to sunset, the sun above -0.833 degrees. That is the almanac's sunrise and
  sunset (the sun's upper edge on the horizon, with standard refraction), the times tide tables and
  chartplotters give.
- *Nautical twilight* (lighter): from sunset until the sun is 12 degrees below the horizon, and from
  that point in the morning until sunrise. At sea the horizon is still visible in it.
- *Night* (darker): the sun more than 12 degrees below the horizon.

**Method.**

1. The track is cut into equal stretches of time: one per pixel on the studio timeline and 1500 on
   the charts (about 3.4 and 1.8 minutes for a 44-hour track).
2. For the sample in the middle of each stretch, the sun's elevation is computed at the track's
   position (latitude and longitude) and the sample's UTC time, from the solar declination, the
   equation of time and the hour angle (the U.S. Naval Observatory's approximate solar
   coordinates).
3. Each stretch is classed as day, twilight or night by the thresholds above, and neighboring
   stretches with the same class are joined.
4. Each edge between a band and its neighbor is then found to the second: between the two stretches'
   middles, the time at which the sun crosses the threshold that separates them is found by
   bisection, using the position of the nearest sample.

The bands therefore move with the animal and the season: an animal moving east sees sunrise earlier,
and a track in June has shorter nights than one in October. The same elevation splits day from night
in *Roll by depth* above (at 0 degrees there).

**Accuracy.** Against the astral library's times for 39.9 N, 69.3 W on 2025-08-28 (sunrise 10:01:51
UTC, sunset 23:14:06, nautical dawn 09:00:01), the computed elevation is within 0.05 degrees and the
band edges within 15 seconds, whatever the number of stretches. Near the horizon the sun moves about
0.19 degrees a minute at that latitude in late summer. A position error moves the times little: 10 km
east or west is about half a minute. The bands are the sun's light alone: the moon is
tinted separately (see `Moonlight`_), and cloud and haze are not included.

Water temperature
-----------------

Tracks exported since biologger-sim f874bc4 carry the water temperature measured by the tag
(:src:`web/src/viewer/temperature.ts`; the export is described in the biologger-sim
`track bundle columns <https://biologger-sim.docs.lhzn.io/tracks.html>`_).

**What it is.** The tag's external temperature sensor reads the water around the animal, so the
value is the temperature at the animal's depth at that moment, not the sea surface temperature.
Read against depth it is a temperature profile of the water column the animal swims through:
the steps in temperature on a dive mark the thermocline. The same depth-temperature profiles
locate archival-tagged fish when matched against an ocean model (:cite:t:`braun2018hmmoce`; for
swordfish, :cite:t:`braun2019swordfish`), and, fed into a forecast model as observations, shark-borne
profiles cut surface temperature forecast error by up to 40% :cite:p:`mcdonnell2026`.

**How it is logged and carried.** The tags log temperature at their own rate and resolution, which
the raw files show:

- WHOI.006 (2025): a reading on every accelerometer record, at 0.01 degree resolution;
- WHOI.009 (2022): once a second, at 0.1 degree;
- RED001 (Wildlife Computers): about once a second, at 0.05 degree.

biologger-sim fills the records between readings by linear interpolation in time, holding the first
and last readings flat beyond them, as it does depth; it does not smooth. The bundle then keeps the
value at each 1 Hz output sample (the ``temperature_c`` column, degrees C). A track exported before
that version, or from a file without a temperature column, shows none of what follows until it is
re-exported.

**Where it appears.**

- The readout and the hover readout, to 0.1 degree.
- The *Water temperature* chart, under the depth chart, sampled as the other charts are.
- The *temperature* series on the studio timeline.
- The track color (Controls, Track color, *Water temperature*): the mean over each drawn stretch of
  the line (per sample up close, as for ODBA), on a ramp from navy (cold) through blue, teal and
  yellow to red (warm). The ramp spans the track's own range, its stretch means from the 1st to the
  99th percentile, widened to whole degrees and to at least 2 degrees, so a few odd values do not
  compress the rest; colors past the ends hold the end colors. Because each track gets its own
  range, a color does not mean the same temperature on two tracks; the legend gives the range.
  Colormap guidance for oceanography and science communication favors ramps that are perceptually
  uniform and readable with color vision deficiency :cite:p:`thyng2016cmocean,crameri2020misuse,kovesi2015colormaps,machado2009cvd`;
  this ramp has not yet been checked against those tests.
- *Set the middle* (under *Water temperature* in Controls): a slider in half degrees that puts the
  ramp's middle, where teal turns to yellow, at a chosen temperature. The ends stay where they are;
  each half of the ramp stretches to fit, so the track splits into water cooler and warmer than the
  chosen value at a glance. The legend names the middle, and the link keeps it (``tmid``), so a
  shared view or a saved moment shows the same colors. With *Thermoclines* on, a dashed ring marks
  the depth where the nearest profile reaches that temperature (see `Thermoclines`_).

**Limits.** A temperature sensor takes time to settle when the water around it changes, so on a fast
dive or climb the reading lags the depth: through a thermocline it reads warm for a moment on the way
down and cool on the way up. Compare the descent and ascent through the same layer before reading a
step as a feature of the water. The interpolation draws a straight line between readings, which is
fine at one reading a second; it cannot show structure between readings logged further apart.

Light level
-----------

Some tags carry a light sensor, such as the Wildlife Computers and Lotek depth recorders. Their tracks show the *Light level* chart above VeDBA, a *light level* series on the
timeline, and the value in the readout.

**Units.** The level is the number the tag logged, with no conversion to lux or W/cm\ :sup:`2`. A higher
number is more light.

- *Wildlife Computers tags* use a logarithmic scale. Published conversions for two other models, the Mk9
  (`trawllight <https://github.com/sean-rohan-NOAA/trawllight>`_) and SPLASH
  (`PANGAEA parameter 78002 <https://epic.awi.de/28693/1/Bor2008z.pdf>`_), make 20 units a tenfold change in
  light. A rise from 50 to 100 is then about 300 times more light, not twice as much.
- *Lotek tags*: the scale has not been confirmed.

Levels from different tag models cannot be compared.

**Resampling.** The tags log light every 0.5 to 1.04 s, and the track holds one sample per second.
biologger-sim gives each sample the reading nearest in time (the ``light_level`` column) and leaves it blank
when no reading lies within 2 s. Light is not interpolated, unlike depth and temperature: a flash changes
the reading at once, and interpolation would add levels that the tag never logged.

**Drawing.** The chart draws at most about 3000 steps. In a long time window each step covers many samples, and the
chart draws two lines: the highest and the lowest sample in each step. The timeline fills the band between
the highest and lowest sample in each pixel column. A flash in the track therefore shows at any zoom. When
the window is short enough to draw every sample, the chart has one line. The readout gives the sample at the cursor.

**Rises at night.** The sensor does not record the source of the light:

- *A light on the camera.* The level jumps when the light comes on and stays high or flickers at every depth.
  Check the deployment's notes for a camera.
- *Moonlight or twilight.* Both fade with depth. Compare the level with the shading behind the chart.
- *Bioluminescence.* It can be brief and occur at any depth. A rise alone does not prove it.

**Limits.** A flash that falls between two readings, or in a reading that is not nearest to any sample, is
missing from the track.

Thermoclines
------------

A track with water temperature also shows where temperature falls fastest with depth, estimated
from the animal's own dives (:src:`web/src/viewer/thermocline.ts`). Nothing is fit to a model and
nothing comes from outside the bundle: each descent from near the surface to depth, and each ascent
back, records temperature at every depth it passes, like a CTD cast. Swordfish make that pass twice a
day, near the surface at night and at several hundred meters by day
:cite:p:`lerner2013,braun2019swordfish,willis2026`. Placing the thermocline at the steepest
temperature fall is the maximum-slope method. :cite:t:`fiedler2010` compared it with four other
objective methods on 200 CTD profiles and found a variable representative isotherm estimated
thermocline depth and strength best; the portal has not adopted that method.

**Method.**

1. *Passes.* A descent runs from the last sample at 15 m or shallower to the first at 300 m or
   deeper, within two hours; an ascent the reverse. A track that never reaches 300 m uses passes to
   60 m instead, so it shows only shallow layers. The 30 minutes on either side of a pass join its
   profile, so the surface layer and the water below 300 m are sampled. On these tracks the full
   passes are mostly the dawn descent and the dusk ascent, about two a day.
   *Partial passes* are the shorter excursions from 15 m to 40 m and back, with 5 minutes of readings
   on either side. They sample only the top of the upper layer, so each keeps at most its upper
   layer, drawn fainter, and none is joined into the layer lines. Night excursions are mostly
   shallower than that: on WHOI.001_20260728, 15 of 619 excursions below 15 m reach 40 m.
2. *Profile.* The median temperature in each 2 m depth bin over the pass, empty bins filled by a
   straight line between their neighbors, then a running mean over three bins (6 m). A pause during
   the descent adds readings to its own bins and does not move the profile.
3. *Layers.* The fall rate is the temperature drop per meter. A layer is a run of bins falling at
   least 0.05 degrees C per meter, whose steepest bin reaches 0.1 and whose top is at least 1 degree
   warmer than its bottom; runs closer than 30 m are one layer. Each pass keeps its two layers with
   the largest temperature drop, named upper and lower by depth, not by season or a fixed depth.
   The 30 m is a judgment between two cases in the data: inside WHOI.001_20250827's broad lower
   layer the fall rate dips for 24 m, which would split it, while WHOI.006_20250828's two layers are
   38 m apart.
4. *Strength.* A layer's steepest fall names it *weak* below 0.2 degrees C per meter (under twice
   the 0.1 a layer must reach), *moderate* to 0.5 and *strong* from 0.5. The bounds are a judgment on
   the passes so far: WHOI.001_20260728's upper layers reach 0.30 to 1.40 and its one lower layer 0.10.
   A pass that finds no layer still measured the water: it reports the steepest fall it saw, over the
   whole profile for the upper layer and from 30 m below the upper layer for the lower one (a steep
   run any nearer would have joined the upper layer), so an absent line is a measurement and not a
   gap in the data.
5. *Between passes.* A layer's steepest depth is joined in time between consecutive full passes that
   both show it when they are at most 12 hours apart, and held for 6 hours around a pass otherwise;
   elsewhere there is no line. A dusk ascent and the next dawn descent are joined; a dawn descent and
   the dusk ascent about 15 hours later are not, since the animal spends that time deep and far away
   and no pass measures the layer in between.

**Where it appears.**

- The *upper thermocline* and *lower thermocline* series on the studio timeline: dashed lines on
  the depth scale, cyan for the upper layer and fuchsia for the lower. The same two colors mark the
  layers on every chart below.
- Dashed lines on the *Depth* chart, and the readout's *Thermoclines (from the tag)*. The chart's
  tooltip adds *Upper layer* and *Lower layer* rows from the pass that speaks for the time: the
  layer's strength and steepest fall ("weak, 0.10 °C/m"), or "none" with the steepest fall that
  pass measured, within 6 hours of a pass that found no layer. The depth chart
  has a square-root depth axis (rules at 0, 25, 100, 250, 500 m and on down to the seafloor), so the
  upper 100 m takes about a fifth of the height over a 3,000 m seafloor and the layer's pass-to-pass
  changes show; on a linear axis they were under a pixel.
- The *Temperature section* chart, under *Water temperature*: the whole deployment at once. Each pass is a column
  colored by the temperatures it measured, on the track's temperature scale, over only the depths
  it sampled, so the time between passes stays empty. Circles mark each pass's upper thermocline
  and squares its lower one, with a bar for the layer from top to bottom; hollow, fainter circles
  are partial passes. Dashed lines join full passes as the layer lines do. The animal's depth is a
  gray line and night is shaded. Depth is on a square-root scale, so the upper 50 m has room. A click
  on a column moves the cursor to that pass and opens its *temperature profile* over the chart:
  temperature against depth as the tag measured it, the layers shaded from top to bottom, the
  animal's depth at the cursor and, for a descent, the sensor lag. Esc or a click elsewhere closes
  it. A click between passes only moves the cursor. On WHOI.001_20260728 it shows the upper layer between 13 and 33 m over 8.7 days,
  the surface water warming from about 23 to 25 degrees, and the animal at 10 to 25 m each night.
- *Thermoclines* (Controls, Overlays): a translucent gray disk 1 km across, centered under the animal, at each
  layer's depth for the cursor time. The disk is local to the animal; it does not claim the layer
  is flat or known beyond where the animal was.

**Checks.** On WHOI.001_20250827 the three passes give an upper layer steepest at 15 to 29 m and a
lower one at 229 to 289 m (bands 163 to 233, 279 to 345 and 243 to 371 m). Changing the bin (1 to 4
m), the smoothing (2 to 10 m), the extent threshold (0.03 to 0.07), the merge distance (20 to 60 m)
or the minimum drop (0.5 to 2 degrees) one at a time moves each steepest depth by less than its
layer's thickness; on the second day's broad lower layer the pick moves within its band, between 285
and 365 m. Raising the steepest-point threshold to 0.15 or 0.2 drops the lower layer on some passes,
whose steepest fall is 0.15 to 0.22 degrees C per meter. The same settings, unchanged, give one
layer at 21 to 25 m on both of RED001_20220812's passes, an upper layer at a median 17 m on all 48 of
19A0564_20250723's passes (a lower one on 2), and on WHOI.006_20250828 layers near 45 to 55 m and,
on two of three passes, a second at 139 or 229 m.

**Limits.**

- A moving animal samples different water on the way down and the way up, so a pass mixes change
  with depth and change across a front. Two passes hours apart can differ because the water did.
- Sensor lag moves a layer slightly deeper on a descent and shallower on an ascent. A descent's profile
  gives the offset for that descent and the ascent within 3 hours of it (a few meters on these tags);
  the layers are not corrected for it.
- The steepest point of a broad layer is not well defined: the layer's top and bottom, shaded on the
  pass's profile, describe it better than the line.
- Upper and lower are by depth within each pass. Where a pass shows one layer, it is the upper one,
  whatever its depth.

Moonlight
---------

The viewer computes where the moon is and how much of it is lit for every sample, from the
animal's position and the time, as it does the sun (:src:`web/src/viewer/moon.ts`).
:cite:t:`lerner2013` relate swordfish depth to diel and lunar cycles in the western North
Atlantic.

**Definitions.**

- *Moon up*: from moonrise to moonset as an almanac gives them, the moon's center 0.833 degrees
  below the horizon (refraction and the moon's radius), seen from Earth's surface.
- *Lit fraction*: the share of the moon's disc lit by the sun, 0 at new moon and 1 at full,
  from the angle between the moon and the sun seen from Earth.
- *Waxing* (new toward full) while the moon is east of the sun, *waning* after full.

**Method.** The moon's position comes from the main terms of its orbit (the short series of the U.S.
Naval Observatory and of Meeus): its longitude and latitude on the ecliptic, then its right ascension
and declination, then its elevation from sidereal time and the animal's position. Seen from the
surface rather than Earth's center, the moon sits lower by its parallax, about 0.95 degrees times the
cosine of its elevation, which is applied. Moonrise and moonset along the track are found as the
twilight edges are: the moon's elevation is checked through the track in equal stretches, and each
change between up and down is pinned by bisection to the second.

**Where it appears.**

- On the studio timeline and the charts, a silver tint over the twilight and night shading for each
  stretch with the moon up, stronger for a fuller moon (from 3 to 17 percent opacity on the timeline,
  fainter on the charts); hover it for the lit fraction. The tint covers only twilight and night,
  where moonlight matters, so a moonlit night reads lighter than a dark one.
- In the readout and the hover readout: the lit fraction and the elevation ("98% lit, 36° up"), or
  "down" with the lit fraction.
- On the overview, the *Moon* column: the phase on each night a deployment covers, at local solar
  midnight (by the release longitude), drawn with the lit side as seen from the northern hemisphere
  (right while waxing); hover a disc for the date and lit fraction. A deployment longer than a day
  shows its first and last nights only, with the number of nights on hover.
- The studio timeline's *moonlight* series (off until chosen): the lit fraction in percent while the
  moon is up, 0 while it is down.

**Accuracy.** Against the astral library at 39.9 N, 69.3 W, moonrise and moonset fall within 1.5
minutes on six dates in 2022 and 2025, and the elevation agrees to 0.1 degree once astral's
center-of-Earth value is corrected for parallax. The lit fraction is above 99 percent at the
published full moons of 2022-08-12 and 2025-07-10, below 1 percent at the new moons of 2025-07-24
and 2025-08-23, and within 2 percent of half at the first quarter of 2025-08-31.

**Limits.** The lit fraction is not brightness. A half moon gives about a tenth of the light of a full
moon, not half; a moon low in the sky is dimmer than one overhead, through more air; the moon's
distance changes its brightness by about a third over a month; and cloud can remove it altogether.
None of these enter the tint or the series yet. Tags with a light sensor (the Wildlife Computers tags,
such as RED001's) record the light at the animal, which includes all of them.

Current direction
-----------------

On a track with the current correction, the 3D view shows where the water flows, as streamlines or as arrows,
chosen under Controls, Current (lines, arrows or off) and kept in the page's link (``flow=lines``,
``flow=arrows``, ``flow=off``). Arrow glyphs are one of the flow displays compared in the user study of
:cite:t:`laidlaw2005comparing`, where displays built on streamlines did better than a regular grid of arrows at
tracing where the flow carries a particle;
:cite:t:`ware2014improving` give design guidance for current displays, including the moving marks used here.

- **Streamlines** (the default where the bundle carries the model's own cells, ``current_field/``; NECOFS runs
  for now): light lines crossing the track, traced through the ocean model's native cells (FVCOM triangles and
  sigma layers) at the animal's depth and the model hour of the sample they start from
  (:src:`web/src/viewer/streamlines.ts`, :src:`web/src/viewer/currentField.ts`). Element values are averaged to
  the triangles' corners and interpolated linearly inside each triangle, in depth between layer centers, and in
  time between model hours. A line starts on the track wherever the animal crosses a multiple of 25 m of depth,
  going down or up, and once an hour where it crosses none (in the mixed layer, say). A dive therefore leaves a
  column of lines, one per 25 m, each with the model's current at the moment the animal passed that depth, so the
  model's time is read off the track's own timeline. A level that has started a line starts another only after
  the animal has been 2 m away from it, so sensor jitter across a level counts once. Only the lines within an hour
  of the cursor time are drawn, and they follow the cursor as the track plays. A line reaches up to 0.45 of the
  arrows' spacing each way; it stops at the edge of the cells kept around
  the track (3 km), below the seafloor, or where the current falls under 1 cm/s. Unlike the evenly spaced
  streamlines of :cite:t:`jobard1997evenly`, which fill the plane, these are seeded only along the track; they are
  faint (opacity 0.15) and colored by the speed where they cross the track. Along each line, marks with a solid head and a tapering tail sit at even travel times, as
  particles released at a steady rate would, so they bunch where the water is slow. They move on a display clock
  on which 1 m/s crosses the view in 20 s, whether the track is playing or paused, and stop while the tab is
  hidden. They hold still with "Move the marks" unticked (``anim=0`` in the link) or when the system asks for
  reduced motion. To see more of the field around the track, "Line length" lets each half of a line run on
  through 1 or 2 of the model's cells past the one it starts in (``reach=1`` or ``reach=2`` in the link), and
  never shorter than the usual 0.45 of the spacing. Lines that long can meet, so, as in
  :cite:t:`jobard1997evenly`, a line is cut short where it comes within half a spacing of one already drawn at
  the same 25 m level, and a seed that close starts none. Hover a line for the current at the track. The lines show the model's flow at one instant
  and one depth, not where the water goes over the following hours. They come from the native cells, while the
  applied correction (and so the arrows and the track) used forcingkit's 0.002 degree regrid of the same model;
  the two agree to about 1 cm/s below 100 m and can differ by several cm/s nearer the surface.
- **Arrows** (the default on tracks without the model's own cells, such as DOPPIO and HYCOM runs), along the
  track in the 3D view, as fine vectors: the head sits on the track and the shaft reaches back
  toward where the water comes from. Length grows linearly with speed up to full length at 0.5 m/s, on every
  track alike, and never falls below about a third of full length, so weak flow still shows its direction. Each arrow
  is the vector mean of the applied current over a stretch of track distance. The arrows show at every zoom,
  spaced along the track so neighbors do not overlap (sparse in a whole-scene view, denser as the view comes
  closer), and keep about the same size on screen. Where the track doubles back, arrows from different passes can
  sit close together.
  Stretches where the model had no value for more than half the samples get no arrow.
- **Tilted by the vertical current**, where the model gives one: each arrow rises or sinks with the stretch's
  mean upward current, exaggerated by the same factor as the depth, so it lies along the water's path as the
  scene draws it. At 5x, RED001's arrows tilt about 3 degrees at the median; they tilt steeply where the
  horizontal flow is slack, since a small vertical current is then most of the flow. The legend states the
  exaggeration; turn tilting off under Controls ("Tilt with the vertical current"), a setting kept in the
  page's link (``tilt=0``). Length still follows the horizontal speed. On a model that gives no vertical
  current (HYCOM, NYOFS, DBOFS, until forcingkit computes one), the arrows stay horizontal.
- **On the current chart**, a row of arrows along the top: the hourly mean direction, north up, colored by the
  hourly mean speed; hover for the values. The chart thins them to fit its width.

Arrow colors come from the standard currents ramp that the lab's other current displays use (cmocean "tempo"
hues; a fixed log scale from 0.02 to 3.1 m/s, so a color means the same speed on every track and product). The
ramp has a table for light backgrounds and a twin for dark ones; the arrows take the one that contrasts with what
is behind them: the dark twin over shallow (pale) seafloor and on a light page, the light table over deep (dark)
seafloor and on a dark page.

Deep here means seafloor deeper than 1,500 m. The legend shows one bar, the table for the seafloor under the
animal at the cursor, and swaps it when the animal crosses that depth. Lines and arrows elsewhere in view take
the table for the seafloor under them, so the two can differ: the same speed is darker over the shelf than over
the deep water.

Line colors follow the same rule. Links from before the streamlines that turned the arrows off (``arrows=0``)
open with the current off. The current display is meant to be read against the track's ODBA
coloring: heading into the arrows at high ODBA is swimming against the current, low ODBA with the track bending
along them is coasting. Keep in mind that on runs whose through-water speed comes from ODBA (``odba_scaled``),
ODBA and the corrected track are not independent; the animal's heading against the arrows is the more independent
comparison. Like the rest of the current, the lines and arrows show the model's current at the animal's depth,
not a measurement.

Hover readout
-------------

Resting the pointer on the track in the 3D view shows that sample's values: time, depth and height above the
seafloor, heading and pitch, ODBA, the through-water speed dead reckoning used, the applied current, and the
model's vertical current where the model gives one (:src:`web/src/viewer/hover.ts`). On a current arrow it shows what the arrow stands for: the mean current over its
stretch of track, the stretch's length and time span, and how much of it had no model value. On a current line it shows the time and depth where the
line starts on the track, the model's current there (horizontal speed and direction, then the vertical current where
the model gives one), the model's source, and, where the field records them, the upstream collection, the day its
server last wrote the files ("pub.") and when they were retrieved ("as-of"); a ring marks that point on the track. Double-click the
track to move the cursor there. An arrow's readout includes its mean vertical current where the model gives one. The readout hides while dragging the view; turn it off under Controls, Overlays
("Track tooltip"), a setting kept in the page's link.

Physics inspector
-----------------

An inset over the 3D view, shown by default, draws the animal at the cursor time and the velocities and
accelerations its track gives. The Physics button, or Controls, Physics, turns it off; a link keeps the choice
(``phys=off``) (:src:`web/src/viewer/InspectorChrome.tsx`). Tracks come from different
methods, so some of the values depend on the method: the swim speed through the water is measured,
modeled or set, depending on the track model.

If the track takes the swim along the heading, sideslip comes only from the current and from climbing
while rolled. The inset's own (i) panel lists every symbol and arrow.

Saved moments
-------------

A moment is a point on a track page kept with a title and a note, to come back to or to show
someone. It keeps the cursor time, the page's settings (track colors, exaggeration, arrows and the
other controls) and the 3D camera, as the page's own link holds them
(:src:`web/src/lib/moments.ts`). Moments exist on the published viewer only; on the hub the button
and the *Moments* page are absent.

Saving a moment
~~~~~~~~~~~~~~~

1. On a track page, move the cursor to the point (with the charts, the studio timeline or
   playback) and set up the 3D view as you want it remembered.
2. Press *Save moment* in the row under the readout. A form opens below the row;
   press the button again, or *Cancel*, to close it without saving.
3. The *Title* starts as the deployment, the UTC time and the depth. Change it to say what the
   moment shows (up to 120 characters).
4. Add a *Note* if you like (up to 4,000 characters): what you see there and why it matters.
5. To share it at once, fill in *Share with* (see below); otherwise it stays private.
6. Press *Save moment*.

The view is taken when you press Save, so the camera and cursor can still be moved while the form
is open. A line under the title gives the cursor's time and depth, which Save keeps. Until you
change the title, it follows the cursor too; once you type in it, it stays as you wrote it.

Once saved, the form belongs to that moment. The line under the title gives its saved time, and
moving the cursor no longer changes anything in the form. It stays open with *Save changes* (for
the title, note and sharing; not the time), *Copy link*, *Email* and *Done*. To keep another
point, press *Done*, move the cursor, and press *Save moment* again.

Sharing
~~~~~~~

A moment is private until shared. Under *Share with*, type the email addresses people sign in to
the viewer with (up to 20); the box suggests everyone who has signed in, and each address becomes a
chip when you pick it, press Enter or type a comma or space. Backspace in the empty box, or a chip's
×, removes one. Or tick *Everyone with access* for everyone who can open the viewer. Your own
address is left out, since you own the moment. Some people use another address than the one they
sign in with; the viewer's maintainers can record it as an alias, and a moment shared with the alias
is then kept under the sign-in address and shows on that person's *Shared With Me*, including
moments shared with the alias before it was recorded. Saving applies the list: it replaces the previous one, so removing an address and
saving takes the moment away from that person, and unticking *Everyone with access* makes it
private to the named people again. An entry that is not an email address stops the save with a
message, and nothing changes.

The people it is shared with see it on their *Shared With Me* tab and as a mark on the studio
timeline. They can open it and reply by email; only its owner can change or delete it. Sharing
does not notify anyone: use *Email* to tell them.

The Moments page
~~~~~~~~~~~~~~~~

*Moments* in the header opens the page, with two tabs:

- *Saved Moments*: your own, each with its deployment, time, note and who it is shared with
  ("private", named people, or everyone with access).
- *Shared With Me*: other people's moments shared with you or with everyone, each with its owner.

Moments are listed by their time along the track. When your moments span more than one deployment,
a *Deployment* menu narrows the list to one. The tab and the deployment are kept in the page's
address, so a link to the page opens the same view.

Each moment has:

- *Open* (or its title): the track page as saved, with the cursor, settings and camera. A moment on
  a track that has since been re-exported opens the new run at the same time.
- *Email*: see below.
- *Edit* (your own only): the same form as on the track page, for the title, note and sharing.
- *Delete* (your own only): asks first, then removes the moment for good, for the people it was
  shared with too.

The studio timeline
~~~~~~~~~~~~~~~~~~~

In the studio and full-screen views, the timeline marks this deployment's moments with small
triangles along its top: blue for your own, pink for moments shared with you. Rest the pointer on a
mark for its title; click it to move the cursor there. The click leaves the camera and settings as
they are; use *Open* on the *Moments* page to return to the saved view. Moments saved on another run
of the same deployment are marked at their time too, since the runs share the tag's timeline.

Email
~~~~~

*Email* opens a new message in your mail program; the portal sends nothing itself. On your own
moments it is addressed to the people the moment is shared with by name (none if it is shared only
with everyone); on the *Shared With Me* tab it is addressed to the owner, as a reply. The subject is
the title; the body has the note, the deployment and UTC time, and the link. From the track page the
body also carries the readout's numbers at the moment's time when they fit, including the animal's
position. The link
opens only for people who can sign in to the viewer. If no mail program is set up on your computer,
*Email* does nothing visible; use *Copy link* in the form instead and paste the link into a message.

Storage and privacy
~~~~~~~~~~~~~~~~~~~

Moments and their notes are kept in the viewer's Cloudflare database under your sign-in email,
behind the same Cloudflare Access sign-in as the viewer, until you delete them. Unlike the visit
log, they are not deleted after 180 days. The visit log records that a moment was saved, shared or
emailed, and how many people it was shared with, but not its title, note or addresses.
