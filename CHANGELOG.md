# Changelog

All notable changes to the Racks 3D companion are documented here.

## [Unreleased]

- feat: the whole top bar — view switcher, mode toggles and GLB export buttons — now collapses under the same curtain as the bottom docks, leaving a "Виды и режимы" tab on screen
- feat: global "Свободная камера" toggle in the top bar allows or forbids free orbit, pan and zoom in every view, while view switching and camera fly-overs keep working
- fix: the dark plate behind the cabinet drawer gaps now stands clear of the carcass front and flanks, so the gaps stop flickering between shadow and olive steel
- test: cabinet regression check (the gap plate stays proud of the carcass front and inside its flanks)
- fix: the VT100 coiled keyboard cord runs past the rear-right corner of the casing instead of cutting through the lower base, and ends in the keyboard jack
- test: VT100 cord regression test (every cord vertex stays outside the lower base and the upper shell volumes)
- fix: the chrome backrest beam of the operator chairs is closed with end caps, so the spine no longer shows an open tube hole behind the seat
- fix: the VT100 parting seam band now clears the upper shell and the lower base on every side, so the dark stripe between the two enclosure halves stops flickering on the rear, the front and the flanks
- feat: computer room night lighting re-graded for depth — a thinner cool fill, a stronger warm key from the windows, a colder rim and a dimmer ceiling lamp level, with the image-based fill pulled down, so every rack gets a lit face and a shadow face
- feat: the key light casts a soft PCF penumbra in the room and the solo studio scenes, so the shadow edge of the equipment fades instead of cutting a hard line
- feat: floor contact shadows under every device, electrical cabinet, tape library and operator chair, taken from the shared LAYOUT and ROOM_PROPS anchors, so the equipment sits on the raised floor instead of floating
- feat: the raised floor carries a seamless procedural roughness map that breaks the specular highlight into worn patches instead of one uniform sheet
- feat: operator desk dressing on the VT52 and VT100 desks — a ceramic mug, a SHIFT LOG clipboard and a pencil, mirrored between the two desks and toggleable from the room dock
- test: layout unit tests for the contact shadow decals (one per device and per floor-standing prop, anchored on LAYOUT and ROOM_PROPS) and a props test that the desk dressing stays on the tabletop inside the desk footprint
- feat: computer room dressing with procedural Night Shift props — venetian-blind windows on the back and left walls, operator chairs pulled up to the VT52 and VT100 desks, two filing cabinets and a three-bay magnetic tape library along the right wall, and a wall-mounted fire extinguisher
- feat: the room overview dock gains per-group toggles for the procedural props (blinds, chairs, cabinets, extinguisher, tape shelves)
- test: room props unit tests (anchors inside the shell, per-toggle group visibility, night/studio retint, backrest-to-spine clearance)
- fix: VT52 and VT100 PC keyboard typing now preserves the typed character, so lowercase letters and Shift symbols reach the terminal instead of always landing as uppercase legend characters
- feat: the room overview now shows an actions dock with the time-of-day lighting toggle and a global sound master switch that mutes the PDP-11, ASR33, LP11, VT52 and VT100
- fix: VT52 and VT100 now accept PC keyboard typing in the 3D overview, screen and keyboard views, not only while the flat text mode is open
- fix: the room overview camera now stands at human eye height inside the room instead of rising above the suspended ceiling and looking through the roof
- test: regression check for the room overview camera sitting at human eye height below the ceiling
- change: VT52 keyboard faceplate, the right option bay and its protruding document shelf strip now use the dark matte DEC crinkle enamel finish (charcoal color + bump) instead of the odd brown mottled texture
- fix: LP11 output basket guide rails now hook over the top-rear cabinet edge and stay behind the rear face instead of cutting through the housing and the rear nameplate
- fix: LP11 paper stripe and tractor pin hole rhythm is unified across the printed web, the curved feed/output strips and the top sheet of the output stack — one-row-tall stripes alternate per line, and pin holes sit one per line with a diameter of 0.6 line height
- fix: PDP-11/70 faceplate no longer paints the dark field right of the ADDRESS and DATA bands; both bands and the top status strip end on the right edge of the least significant LED
- feat: PDP-11/70 panel lamps are larger garnet lenses with a red halo bloom, and the toggle paddles are molded round with smooth normals instead of showing sharp edges
- test: faceplate layout unit tests (register border, addressing lamps alignment, no field right of the register, status strip width)
- feat: computer room walls get the Night Shift Watch treatment — an off-white upper wall over a dark teal painted dado up to 1.05 m, a skirting board standing proud of the wall and a wall angle tucked under the ceiling tiles, all re-tinted with the night/studio lighting mode; the shell ends at the ceiling line instead of running up past it
- test: wall shell unit tests (paint band split, inward-facing faces, skirting projection, wall angle framing the ceiling field, night/studio palette)
- feat: VT52 and VT100 now stand on the Night Shift Watch computer-room task desk — a walnut HPL top with rounded corners on an olive-gray steel frame with apron rails and a drawer pedestal — re-proportioned from the scanned desk (1.61 x 0.83 m top, 47 mm thick)
- change: both terminals share one desk model instead of separate oak and walnut boxes; desk contact shadows follow the new footprint
- test: desk footprint unit tests (desk covers the terminal, contact shadow covers the desk, neighbour desks stay apart)
- feat: suspended ceiling with twenty recessed 1200 x 600 troffer lamps closes the computer room from above; the four lamps over the equipment light the room with warm area light (skipped on software WebGL) and the ceiling hides itself while the camera is above it, so the room overview stays open
- test: ceiling layout and geometry unit tests (tile module snapping, troffer placement, face winding, camera-hidden toggle)
- feat: solo studio scene for each device alongside the room scene with a single WebGL renderer
- feat: solo mode isolates the selected device while room mode keeps the rest of the equipment visible to the camera
- feat: export the whole computer room to GLB
- feat: unified computer room scene on a single WebGL renderer with camera view navigation between the room overview and PDP-11/70 angles
- feat: smooth camera fly-over between views with mouse-interrupt handling
- feat: shared room layout used both for device placement and camera view resolution (PDP-11/70 plus slots for ASR33, LP11, VT52 and VT100)
- refactor: PDP-11/70 racks extracted into a renderer-agnostic device module
- refactor: room floor, walls, fog and night/studio lighting moved into a shared room environment
- change: standalone "solo" front panel mode removed; the panel is inspected via the "Панель" camera view
- chore: removed unused AI Studio server dependencies, metadata and assets
- chore: removed broken VT100Viewport copy from the VT52 project
- test: unit tests for room layout, view registry and camera tween
- feat: ASR33 teletype integrated into unified room scene with its own view group and dock
- feat: LP11 line printer integrated into unified room scene with its own view group and dock
- feat: VT52 terminal integrated into unified room scene with its own view group and dock
- feat: VT100 terminal integrated into unified room scene with its own view group and dock
- change: VT52 and VT100 now stand on desks with legs at operator height instead of resting on the room floor
- fix: VT100 now shows its own VT100 welcome text instead of the VT52 demo buffer
- test: demo buffer regression tests for the VT52 and VT100 terminal models
