# Prompt pack — ZhugeZ studio room assets

File này chứa prompt để đưa cho model tạo ảnh hoặc tạo model 3D khác. Prompt viết bằng tiếng Anh để bạn copy trực tiếp.

## Cách dùng

1. Tạo **studio desk** trước. Duyệt hình dáng bàn, chất liệu gỗ và tỉ lệ khay MIDI.
2. Với mỗi món, gửi **khối STYLE LOCK** + **prompt riêng của món đó** + ảnh sản phẩm tham khảo.
3. Gửi lại ảnh bàn đã duyệt làm style reference cho mọi món tiếp theo. Đừng yêu cầu model tự chọn style mới mỗi lần.
4. Nếu model chỉ tạo ảnh: thêm **IMAGE OUTPUT**. Ảnh này dùng làm concept/tham chiếu, không phải model có thể xoay trong Three.js.
5. Nếu model tạo mesh: thêm **3D OUTPUT**. Nhận file `.glb`, giữ các bộ phận có animation thành object riêng.
6. Dựng blockout cả phòng trước khi hoàn thiện toàn bộ asset. Ghép thử để kiểm tra vật nào bị che, rồi mới thêm chi tiết.

**Lưu ý về độ giống sản phẩm:** các tên, màu và biến thể bên dưới lấy từ Gear & setup của trang. Mô tả không thay thế ảnh sản phẩm. Nếu thiếu ảnh của model chính xác, yêu cầu model báo thiếu thay vì bịa layout nút, logo hoặc kích thước. NJ81 hiện chưa ghi màu trong danh sách gear; palette gợi ý cho món này là một lựa chọn thiết kế, không phải màu máy đã xác nhận.

## STYLE LOCK — gửi kèm mọi prompt

```text
Create an asset for the same coherent interactive 3D music-production studio.

Art direction: a carefully art-directed miniature studio diorama. Stylized realism with clean silhouettes, restrained detail, soft edge bevels, and physically plausible construction. The objects must look designed and manufactured, not assembled from random cubes. Keep product proportions recognizable. Simplify tiny details that disappear in the final room view.

Shared materials: satin ivory equipment, graphite controls, warm desaturated oak furniture, muted silver hardware, and restrained indigo/periwinkle accents. Background palette: deep navy #070A15, panel navy #0A0F1F, periwinkle #738EE8, lavender #9275F0. Keep a white product white and a black product black. Do not tint every surface purple. Avoid hot pink, magenta, rainbow RGB, chrome overload, and cyberpunk clutter.

Use the supplied approved studio desk image as the style reference. Use the supplied product photographs as the authority for product geometry, control layout, and color. Do not invent branding or write fake specifications.

Design the asset for assembly with other assets. Use plausible relative scale. Leave practical clearances around moving parts. Keep accessories separate unless the individual prompt asks for them. The final room is viewed from above and in front, so prioritize the front and top silhouettes.
```

## IMAGE OUTPUT — cho model tạo ảnh

```text
Output an isolated product visualization of this asset only. Use a front-right elevated orthographic three-quarter view, looking down at approximately 30 degrees. Show the entire object without cropping. Use a neutral gray background, or true transparent alpha if supported. Use neutral studio lighting with a soft key from the upper front-left. Keep the fill neutral. Do not bake purple room lighting into the asset. Do not include furniture, people, a room, captions, dimensions, watermarks, or extra products unless the asset prompt explicitly asks for them.

Also provide a separate reference sheet with front, side, rear, and top orthographic views of the SAME design. Keep geometry, proportions, and controls consistent between views. Do not place this reference sheet inside the isolated product image.
```

## 3D OUTPUT — cho model/tool tạo mesh

```text
Deliver one GLB asset with PBR materials, clean normals, applied object transforms, and usable UVs. Use glTF conventions: Y up, dimensions expressed in meters, and the visible front facing +Z. Place the root origin at the center of the asset's contact plane. Put upright assets on the floor plane. Put desktop equipment on its bottom support plane. Do not invent real-world product dimensions: use supplied measurements, or identify the scale as provisional for later adjustment.

Use descriptive object names from the asset prompt. Keep animated parts separate. Their local pivots must match their physical axes. Reuse materials and geometry where practical. Model silhouette details as geometry. Use textures or normal maps for tiny labels, grooves, grilles, and key legends. Keep decorative lights separate from the asset. Do not include a camera, environment, floor plane, or baked directional shadows in the exported asset.

Prefer standard glTF metallic-roughness materials. Make light strips and indicators independently adjustable emissive materials. Avoid model-specific shaders that require a proprietary renderer. Package texture dependencies inside the GLB. Prioritize a lightweight web asset rather than a high-poly advertising model.
```

## 01 — Studio desk / asset quan trọng nhất

Tên file đề xuất: `studio-desk.glb`

```text
Design one empty professional music-production studio desk. This is the central hero furniture piece of a miniature creative studio.

It must read immediately as a STUDIO DESK, not an office table. Use a wide architectural silhouette, a warm oak worktop with substantial rounded edges, solid charcoal side supports, and a clean central knee opening. Avoid four thin stick legs.

Build three distinct working levels:
- A continuous raised rear shelf for one LG 24GS60F-B monitor and a pair of Ortizan C7 speakers. Leave visible support space beneath this shelf.
- A main work surface for an ATK ACE68 Air keyboard, a mouse, an XPPen tablet, an Arturia MiniFuse 2, an EPZ DAC, and a small microphone. Keep a realistic clear working area.
- A wide slide-out MIDI tray underneath the main surface. It must fit an Arturia KeyLab Essential 88 mk3 without compressing the keyboard's proportions. Show the tray partly extended, with its controls and keys visible. Include plausible rails and adequate vertical clearance. Keep the central knee opening useful when the tray is extended.

Integrate two small rack bays beneath the raised shelf, one on each side of the monitor position. Use dark recessed interiors, paired rack rails, mounting holes, and removable blank panels. The rack panels are decorative furniture fittings; do not invent additional owned audio equipment.

Include a discreet rear cable channel, cable exit holes, and a headphone hook on one side. Keep cable management neat. Add only a narrow optional lavender task-light strip beneath the raised shelf. Do not add equipment, speakers, keyboards, chair, stickers, or a room to this asset.

The design must remain legible from a small elevated front view: the raised shelf, the rack bays, the main desktop, and the extended MIDI tray must be visibly separate.

Object names: desk_frame, desk_worktop, monitor_riser, rack_left, rack_right, rack_blank_panels, midi_tray, tray_rails, cable_channel, headphone_hook, task_light.
Keep midi_tray as a separate object that can slide along local +Z.
```

## 02 — Arturia KeyLab Essential 88 mk3 / trắng

Tên file: `keylab-essential-88-mk3.glb`

```text
Create an isolated stylized 3D model of the WHITE Arturia KeyLab Essential 88 mk3 MIDI controller. Match the supplied photographs of this exact model. Do not substitute a KeyLab 61, a digital piano, or a generic synthesizer.

Preserve the long, low silhouette and the correct 88-note keyboard. The keybed has 52 white keys and 36 black keys. Keep believable key spacing and the correct repeating black-key groups. Do not stretch a short keyboard to fake an 88-key model.

Reproduce the actual arrangement of pads, faders, knobs, display, wheels, and transport controls from the reference. Use an ivory/white body with dark control details. Keep the top controls readable at diorama scale. No stand, desk, tray, wires, or other equipment.

Object names: keylab_body, keylab_white_keys, keylab_black_keys, keylab_pads, keylab_faders, keylab_knobs, keylab_display, keylab_wheels.
Keep pads as separately addressable parts for optional light feedback. Tiny legends can be textures.
```

## 03 — Ortizan C7 / cặp loa trắng

Tên file: `ortizan-c7.glb` — có thể tạo một loa rồi nhân bản khi ghép.

```text
Create one WHITE Ortizan C7 desktop studio monitor speaker using the supplied photographs. Match this product's cabinet proportions, driver arrangement, front details, and actual white finish. Do not substitute a Yamaha HS-series or a generic oversized speaker.

Use a satin white cabinet, dark speaker cones, a restrained edge bevel, and a grille texture where appropriate. The speaker must sit firmly on a flat support plane. Preserve the recognizable tweeter and woofer layout from the reference. No stand or extra equipment.

Object names: c7_cabinet, c7_woofer, c7_tweeter, c7_controls.
Keep the woofer separate, with its pivot at its acoustic center, so a subtle scale or displacement can animate during playback. The second room speaker will be a duplicate of this asset.
```

## 04 — LG 24GS60F-B / màn hình đen

Tên file: `lg-24gs60f-b.glb`

```text
Create a BLACK LG 24GS60F-B monitor, matching the supplied exact-model reference photos. Preserve its widescreen 16:9 display, thin bezel proportions, stand silhouette, and real rear housing. Do not turn it into an ultrawide, curved screen, or television.

Use a satin graphite finish and subtle manufactured edge detail. Show the monitor upright on its own stand. The screen is a flat independent rectangular mesh with correctly oriented UVs so a website artwork can replace the display texture at runtime. Use a neutral inactive screen for delivery. Do not bake an artwork, reflection, or UI into the screen material.

Object names: lg_housing, lg_bezel, lg_screen, lg_stand, lg_base.
Keep the top bezel unobstructed so a separate OBSBOT webcam can mount there.
```

## 05 — OBSBOT Meet 2 / webcam trắng

Tên file: `obsbot-meet-2.glb`

```text
Create a WHITE OBSBOT Meet 2 webcam from the supplied product photos. Preserve its compact body, lens position, front face, and the correct mounting hardware. Do not make a large DSLR, a motorized gimbal camera, or a generic cylindrical webcam.

Use a satin white housing with a dark optical lens and restrained metallic detail. Include its small monitor mount as a separate part. It must be suitable for placement on top of an LG monitor without hiding the lens behind the bezel. No monitor or desk in this asset.

Object names: obsbot_body, obsbot_lens, obsbot_mount.
```

## 06 — ATK ACE68 Air / bàn phím trắng

Tên file: `atk-ace68-air.glb`

```text
Create a WHITE ATK ACE68 Air keyboard using the supplied exact-model photographs. Match the actual compact key layout, case profile, keycap spacing, and control details. Do not add a number pad or replace the layout with a full-size keyboard.

Use a clean white chassis and white keycaps. Follow reference accent keys if present. Keep key legends subtle and use textures rather than raised text geometry. The keyboard should look distinct from the much longer Arturia MIDI controller. No mouse, wrist rest, cables, or desk unless shown as an essential attached product part.

Object names:
- ace68_case
- ace68_keycaps
- ace68_details
```

## 07 — ATK Blazing Sky X1 Ultimate / chuột trắng

Tên file: `atk-x1-ultimate.glb`

```text
Create a WHITE ATK Blazing Sky X1 Ultimate wireless mouse. Use the supplied reference photos for the exact shell contour and button arrangement. Preserve the low ergonomic silhouette, two main buttons, scroll wheel, side buttons, and visible seams. Do not add a honeycomb shell or RGB strips unless the reference has them.

Use a matte white shell, dark wheel, and restrained dark gaps. Keep the silhouette smooth enough to look manufactured. The mouse rests on its bottom plane, with its nose facing away from the user during normal use. No mouse pad or receiver in this asset.

Object names: x1_shell, x1_left_button, x1_right_button, x1_scroll_wheel, x1_side_buttons.
```

## 08 — XPPen Deco 01 V3 / bảng vẽ đen

Tên file: `xppen-deco-01-v3.glb`

```text
Create a BLACK XPPen Deco 01 V3 graphics tablet and its stylus as two separate objects. Match the supplied photographs of the exact tablet revision. Preserve the slim flat body, active drawing area, real shortcut-button arrangement, corner markings, and port placement.

Use matte black with subtle dark-gray surface differences. Make the drawing area visible through material roughness rather than a glowing screen. This is a pen tablet, NOT a display tablet. Do not put an image on its drawing surface.

Place the stylus separately beside the tablet with a clear gap. No hand, cable, computer, or desk.

Object names: deco_body, deco_active_area, deco_buttons, deco_stylus.
```

## 09 — Arturia MiniFuse 2 / audio interface trắng

Tên file: `arturia-minifuse-2.glb`

```text
Create a WHITE Arturia MiniFuse 2 audio interface, following the supplied product photographs. Preserve the low desktop enclosure, actual front-panel connector layout, knobs, buttons, and rear-panel shape. Do not turn it into a full-width rack interface or a different MiniFuse model.

Use a satin white body with dark connector openings and the correct control finishes from the reference. Keep the front face readable in a small studio scene. Use simple recessed sockets instead of modeling hidden internal connectors. Do not add cables or other equipment.

Object names: minifuse_body, minifuse_front, minifuse_knobs, minifuse_inputs, minifuse_indicators.
Make indicator materials independently adjustable.
```

## 10 — EPZ TP35 PRO / DAC bạc

Tên file: `epz-tp35-pro.glb`

```text
Create a SILVER EPZ TP35 PRO portable DAC/AMP from the supplied exact-model reference photographs. Keep its small dongle-like scale relative to a desktop audio interface. Preserve the actual metal-body silhouette, controls, connector locations, and surface details.

Use brushed or satin silver with restrained reflections. Do not enlarge it into a desktop amplifier or invent a display. If a detachable cable is shown, provide it separately. Prefer a simple gently curved cable that can be repositioned during assembly.

Object names: tp35_body, tp35_controls, tp35_ports, tp35_cable.
```

## 11 — Audio-Technica ATH-M50x / tai nghe đen

Tên file: `ath-m50x.glb`

```text
Create BLACK Audio-Technica ATH-M50x over-ear headphones. Match the supplied product photographs for earcup shape, headband profile, hinges, cushion thickness, and visible logo placement. Do not substitute a gaming headset or add a microphone boom.

Use black padded cushions, a matte dark body, and restrained silver accents where the reference shows them. Preserve the recognizable folding and swivel construction. Deliver the headphones in a natural hanging pose that fits a desk hook or headphone stand. Keep the cable separate or omit it for a clean assembly.

Object names: m50x_headband, m50x_left_yoke, m50x_right_yoke, m50x_left_cup, m50x_right_cup, m50x_cable.
Do not include a stand in this asset.
```

## 12 — Razer Seiren V3 Chroma / mic trắng

Tên file: `razer-seiren-v3-chroma.glb`

```text
Create a WHITE Razer Seiren V3 Chroma desktop microphone from the supplied product photographs. Match the actual microphone body, grille, support, base, controls, and RGB lighting locations. Do not invent an RGB ring at the base if the reference places its lighting elsewhere.

Use a satin white housing, dark or metallic grille details according to the reference, and a subtle periwinkle light treatment. Model the actual stand and mounting construction. Do not add a boom arm, pop filter, or shock mount unless the source product includes it.

Object names: seiren_body, seiren_grille, seiren_stand, seiren_base, seiren_controls, seiren_rgb.
The RGB material must be separately adjustable so the website can match the user's selected theme color.
```

## 13 — NJ81 / bàn phím phụ

Tên file: `nj81.glb`

```text
Create an NJ81 mechanical keyboard using the supplied product photographs. Reproduce its actual layout, case shape, keycaps, and any distinctive display or controls visible in the reference. Do not invent details based only on the product name.

The owner's color variant is not confirmed. If a color reference is supplied, follow it. Otherwise propose a restrained charcoal and muted lavender colorway and identify it as a design proposal rather than the owner's exact finish. Keep the design compatible with the same studio material language.

This is a secondary keyboard for the laptop station. No laptop, desk, mouse, or additional accessories.

Object names: nj81_case, nj81_keycaps, nj81_display, nj81_controls. Include display or controls only when confirmed by the reference.
```

## 14 — Máy đĩa than tương tác / thiết kế riêng

Tên file: `turntable.glb`

```text
Design one compact premium turntable for the same miniature music studio. This is a custom design, not a claimed product from the owner's gear list.

Use a graphite rectangular plinth with soft machined bevels, a brushed silver platter, and one black vinyl record with fine concentric grooves. Give the record a small periwinkle center label and a visible center spindle. Include a tonearm pivot, slender tonearm, cartridge, arm rest, speed selector, and a clear physical start/stop button.

Make the platter and record large enough to recognize and click from the room's elevated camera. Keep the tonearm physically plausible: its cartridge can rest on the record without the arm intersecting the spindle or hovering above the grooves. Do not fuse the arm to the record. Avoid transparent dust covers that obscure interaction.

Object names: turntable_plinth, platter, vinyl_record, vinyl_label, center_spindle, tonearm_pivot, tonearm, cartridge, arm_rest, start_button, power_led.

The vinyl_record pivot must sit on the spindle's vertical axis. The tonearm hierarchy must rotate around its physical rear pivot. Put cartridge under tonearm. Provide an adjustable emissive power_led material. Do not animate the whole turntable. No cabinet in this asset.
```

## 15 — Tủ đĩa than / ghép với máy đĩa

Tên file: `record-cabinet.glb`

```text
Design one low record cabinet in the same warm desaturated oak as the approved studio desk. Give it a sturdy rectangular silhouette, a recessed plinth, one open compartment with visible record sleeves, and one closed door or drawer.

The top must be flat and large enough for the approved turntable, with a small practical margin around it. Record sleeves should be thin distinct objects with restrained indigo, cream, and charcoal covers. Use generic abstract artwork. Do not invent album titles or artists.

Keep the cabinet visually lighter than the main studio desk. No turntable, room, speaker, or plant included.

Object names: record_cabinet, record_door, record_sleeves.
```

## 16 — Ghế studio

Tên file: `studio-chair.glb`

```text
Design one compact ergonomic studio chair with graphite structure, muted indigo fabric, a sculpted seat, and a low supportive back. Use a believable central support and caster base. Keep its silhouette refined and compact rather than bulky gaming-chair styling.

Use no racing stripes, oversized headrest, branding, or bright RGB. The chair must fit under the approved desk with the MIDI tray closed, and can sit slightly pulled back when the tray is extended. Check the side view for usable knee clearance.

Object names: chair_seat, chair_back, chair_support, chair_base, chair_wheels.
```

## 17 — Tủ server / home lab

Tên file: `home-lab-rack.glb`

```text
Design one compact home-lab equipment rack for the studio's security and research corner. Use a graphite enclosure, a neat stack of generic rack units, simple ventilation grilles, small status LEDs, and restrained visible cabling at the rear.

The rack is custom room scenery, not a claim that the owner owns particular server models. Do not add invented vendor names, specifications, or a glowing wall of screens. Use soft green, periwinkle, and occasional amber indicators. Keep the front and one side available for sticker decals.

Object names: rack_frame, rack_units, rack_vents, rack_status_lights, rack_cables.
Use a separate adjustable emissive material for status indicators. Do not model every vent hole as geometry.
```

## 18 — Bộ sticker security / texture, không cần mesh dày

Tên file đề xuất: `security-stickers.png` + các PNG rời.

```text
Create a coherent set of separate die-cut sticker designs for a creative security-research studio. Include these labels exactly:
HackerOne, Burp Suite, OWASP, Hack The Box, Kali Linux, DEF CON, TryHackMe, Wireshark, Bugcrowd, nmap, Metasploit.

Use a restrained mix of circles, rounded rectangles, and hexagonal silhouettes with a thin ivory die-cut border. Preserve brand spelling and use recognizable brand color accents. Keep text readable at small size. Use supplied official vector logos if available. If official logos are not supplied, make clean typographic badges instead of inventing approximate mascots or false logos.

Do not replace the names with descriptions. Do not add explanatory cybersecurity text, watermarks, drop shadows outside the cutout, fake affiliations, certifications, or endorsement claims.

Deliver each sticker separately on a transparent background. Also deliver an atlas with consistent padding between stickers and a mapping of sticker names to atlas rectangles. Keep enough internal padding to avoid clipping text. These are flat decals for wall surfaces, not thick 3D badges.
```

## 19 — Vỏ phòng / floor + walls + cửa sổ

Tên file: `studio-room-shell.glb`

```text
Design an open-front miniature studio room shell that fits the approved studio desk and supporting assets. Include a floor, a rear wall, a left wall, understated skirting, and one small window on the left wall. Leave the front and right sides open for the viewing camera.

Art direction: navy and muted indigo walls, a restrained floor material, warm oak accents, and gentle architectural edge bevels. Avoid making the whole room one saturated purple block. Add subtle acoustic treatment only where it supports the music-studio design. Leave a clean area above the desk for security stickers and a small z-star sign.

Use the approved desk's footprint as the scale authority. The desk, extended MIDI tray, chair, record cabinet, and home-lab rack must fit without intersecting each other or blocking the front view. Do not include any of those assets in the shell export.

Keep window glass and the exterior view separate. A night-sky image can be assigned at runtime. The room must work under both dark and light website themes without baked blue lighting on every surface.

Object names: room_floor, room_back_wall, room_left_wall, room_skirt, window_frame, window_glass, acoustic_panels.
No camera or environment in the GLB export.
```

## 20 — Đèn bàn, cây và phụ kiện nhỏ

Tạo từng món riêng bằng một trong các prompt sau. Ghép STYLE LOCK như mọi asset khác.

### Đèn bàn — `desk-lamp.glb`

```text
Design one small adjustable studio task lamp. Use a graphite base, slender articulated metal arm, and a compact ivory shade. Give it a believable hinge system and a downward-facing light source. Keep it small enough to avoid blocking the monitor or keyboard. Include an independent emissive bulb material. Do not include a light cast permanently baked into the lamp's surface. Object names: lamp_base, lamp_arm, lamp_shade, lamp_bulb.
```

### Cây — `studio-plant.glb`

```text
Design one small indoor plant in a simple matte ivory pot for the studio. Use a limited number of carefully shaped muted-green leaves, a believable stem, and visible soil. Avoid a bundle of identical geometric cones. Keep the silhouette asymmetric and readable at small scale. Deliver the plant and pot together, without a floor or other props. Object names: plant_pot, plant_soil, plant_stems, plant_leaves.
```

### Giá tai nghe — `headphone-stand.glb`

```text
Design one compact graphite headphone stand for black Audio-Technica ATH-M50x headphones. Include a stable flat base, slender upright, and a softly curved support that does not crease the headband. Match the approved studio desk's restrained material language. Leave enough clearance for both earcups to hang without intersecting the desk. Deliver the stand alone. Object names: headphone_stand_base, headphone_stand_post, headphone_stand_support.
```

## Prompt ghép phòng sau khi asset đã duyệt

Dùng prompt này cho tool dựng scene. Với model tạo ảnh, đây chỉ là ảnh concept tổng thể, không thay thế các mesh riêng.

```text
Assemble the supplied approved assets into one coherent miniature music-production and security-research studio. Do not redesign, recolor, or duplicate the approved assets unnecessarily.

Composition:
- Place the main studio desk against the rear wall.
- Put the LG monitor at the center of its raised shelf. Mount the OBSBOT webcam on the top bezel.
- Put the Ortizan C7 pair on the same shelf, with sensible spacing and a slight inward angle. Keep both speakers visible.
- Place the ATK ACE68 Air and X1 mouse on the main worktop. Put the XPPen tablet to one side, without overlapping the keyboard.
- Put the Arturia KeyLab 88 on its dedicated lower slide-out tray. Show enough extension to expose its controls and keys.
- Place the MiniFuse, EPZ DAC, and Seiren microphone where their front/top silhouettes remain visible. Hang the ATH-M50x on its hook or separate stand.
- Put the NJ81 at the secondary laptop station.
- Place the turntable on the record cabinet toward the open side of the room. Keep its record and start button visible and easy to click.
- Put the home-lab rack along the left wall without hiding the window or the desk.
- Place the security stickers in a deliberate loose composition above the desk and on the rack. Leave breathing room between stickers.
- Keep the chair slightly pulled back from the extended MIDI tray. Preserve practical legroom and walking space.

Use an elevated front-right orthographic view. Tune the view for the finished website, including a narrow mobile display. Do not let large foreground props hide small gear. Use one warm neutral key light, gentle cool fill, soft contact shadows, and restrained periwinkle practical lights. Keep whites neutral and blacks readable.

For 3D export, preserve named objects and animation pivots. Export one assembled studio-room.glb containing separate objects. Do not merge the vinyl record, tonearm, screen, speaker cones, MIDI pads, or indicator materials into static furniture geometry.
```

## Checklist nhận asset

- Đúng món và biến thể màu đã xác nhận; không bị đổi thành sản phẩm khác.
- Mỗi ảnh/model chỉ có asset được yêu cầu, không tự thêm bàn/phòng/phụ kiện.
- Cùng phong cách với ảnh bàn đã duyệt; không mỗi món một chất liệu hay mức chi tiết.
- GLB có vật liệu/texture đầy đủ, đúng hướng và scale được khai báo.
- Đĩa than, cần đĩa và cone loa còn là bộ phận riêng để chạy animation.
- Màn hình có mesh/UV riêng để thay artwork trên web.
- Thử ghép từ sớm: nhìn thấy gear, MIDI không xuyên bàn, tai nghe không xuyên móc, ghế không chắn khay.
- Kiểm tra tại kích thước hiển thị thật trên mobile, không chỉ ảnh render phóng lớn.

**Thứ tự ưu tiên:** studio desk → KeyLab → màn hình + cặp loa → turntable → ghế → room shell → các gear nhỏ → sticker và phụ kiện. Có thể duyệt từng nhóm rồi ghép thử, không cần đợi tất cả asset hoàn thiện.
