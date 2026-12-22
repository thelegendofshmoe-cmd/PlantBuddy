// Plant Buddy sensor box
// XIAO ESP32C3 on a 70x50 mm perfboard, plug-in moisture sensor sockets on the back,
// photocell in the lid, USB-C on the left side.
// Ready-made STLs: 2 glued-in DuPont sockets (ports = 2, jack_type = "dupont", nothing to buy),
// 5 GX12 aviation jacks with an ADS1115 (the defaults below), or 1 PC fan socket (ports = 1, jack_type = "fan3").
//
// Every size is a parameter below. Measure your own parts before printing:
// jack thread, perfboard holes, and the height of the XIAO's USB-C port.
// Print fit_test first (a 10 minute print) to check the holes.
//
// part = "assembly"  - preview with ghost parts (not for printing)
//        "open"      - base and parts, no lid
//        "exploded"  - lid lifted off
//        "base"      - print open side up, no supports
//        "lid"       - print top side down, no supports
//        "fit_test"  - small plate with each hole to try your parts
part = "assembly";

/* [Box] */
inner_w   = 104;   // left to right (USB side to button side)
inner_d   = 66;    // front to back (jacks are on the back)
inner_h   = 42;    // floor to lid
wall      = 2.4;
floor_t   = 2.4;
lid_t     = 2.4;
corner_r  = 4;     // outside corner rounding
fit       = 0.25;  // gap between lid lip and walls

/* [Sensor jacks on the back wall] */
ports      = 5;    // 1 to 5
jack_type  = "gx12"; // "gx12" aviation jacks, "dupont" for glued-in 1x3 DuPont female housings,
                     // or "fan3" for reused 3-pin PC fan extension sockets
fan_w = 8.2;  fan_h = 5.4;  // fan socket hole: glue the socket in from inside
dupont_w = 8.0; dupont_h = 2.9;  // 1x3 DuPont housing is about 7.6 x 2.5 mm; 10.6 x 2.9 for a 1x4
dupont_collar = 6;  // depth of the glue collar inside the wall
mark_gnd = true;    // engraved dot beside the GND end of each socket (pin 1, on the left seen from the back)
jack_hole  = 12.3; // GX12 thread is 12 mm
jack_pitch = 17.5; // centre to centre; the nuts are about 15 mm across
jack_z     = 28;   // centre height above the inside of the floor
jack_flat  = false; // some GX12 sockets have a flat on the thread; turn on to stop them turning
jack_flat_d = 11.2; // flat to the opposite side of the thread (measure yours)

/* [USB-C on the left wall] */
usb_y = 16;        // centre of the port from the inside of the front wall
usb_z = 17.7;      // centre above inside floor: 5 standoff + 1.6 board + 8.5 header + 1 XIAO + 1.6
usb_w = 13;        // hole size for the plug's rubber end
usb_h = 8;
usb_recess = 1.2;  // outside pocket so thick cable ends still reach

/* [Photocell in the lid] */
ldr_x = 52;        // from the inside of the left wall
ldr_y = 18;        // from the inside of the front wall
ldr_d = 5.3;       // GL5528 style photocell head is 5 mm
sun_icon = true;

/* [Right wall extras] */
wifi_button = true;  // small push button for Wi-Fi setup (D7 to GND)
button_d    = 7.2;   // 7 mm panel button; 12 or 16 mm buttons need a bigger hole
button_y    = 48;
button_z    = 14;
pump_port   = false; // 2-pin GX12 for a pump later
pump_y      = 20;
pump_z      = 22;

/* [How the XIAO is held] */
mount = "perfboard"; // "perfboard": 70x50 perfboard on 4 standoffs. "cradle": the XIAO sits on a small
                     // raised pad against the left wall, with corner tabs; wires solder straight to its pads.
xiao_x    = 0.8;     // cradle: board's left edge from the inside of the left wall (USB-C sticks out a little)
xiao_lift = 3;       // cradle: pad height. usb_z = xiao_lift + 1 (board) + 1.6 (half the USB-C port)

/* [Perfboard] */
pcb_w  = 70;  pcb_d = 50;
pcb_hole_dx = 66;  pcb_hole_dy = 46;
pcb_x  = 1;   // perfboard's left edge from the inside of the left wall
pcb_y  = 2;   // front edge from the inside of the front wall
standoff_h = 5;
standoff_d = 6.5;
screw_pilot = 2.5;  // M3 self tapping into plastic (2.2 for M2.5)

/* [Lid screws] */
boss_d    = 7.5;
boss_len  = 12;   // how far the boss hangs down from the top of the wall
lid_screw = 3.4;  // M3 clearance
lid_head  = 6.2;  // countersink top for M3 flat head
lip_h     = 4;
lip_t     = 1.6;

/* [Vents] */
vent_n = 6;       // slots on each side wall, hidden under the lid's skirt
vent_dz = 7;      // vent centre below the top of the wall
vent_h  = 4;
skirt_gap = 1.6;  // air gap between wall and skirt
skirt_h   = 11;

/* [Labels] */
num_dz = -13;     // port numbers: up (+) or down (-) from the socket centre
label_size = 7;   // "Plant Buddy" on the lid
label_x = -1;     // -1 = automatic position
label_y = -1;

/* [Feet] */
feet = true;      // round pockets for stick-on rubber feet
foot_d = 10.5;

$fn = 48;
eps = 0.01;

ow = inner_w + 2*wall;
od = inner_d + 2*wall;
oh = floor_t + inner_h;

// port 1 is on the left when you look at the back, where you plug in
function jack_x(i) = inner_w/2 + ((ports-1)/2 - i) * jack_pitch;
boss_off = boss_d/2 + 0.2;   // boss centre from the inside walls
boss_pos = [[boss_off, boss_off], [inner_w-boss_off, boss_off],
            [boss_off, inner_d-boss_off], [inner_w-boss_off, inner_d-boss_off]];

// ---------------------------------------------------------------- helpers
module rbox(w, d, h, r) {
  hull() for (x = [r, w-r], y = [r, d-r]) translate([x, y, 0]) cylinder(r=r, h=h);
}
// round hole in a wall, with a pointed top so it prints without support
module teardrop(d, len) {
  rotate([90, 0, 0]) linear_extrude(len, center=true)
    union() { circle(d=d); rotate(45) square(d/2); }
}
module jack_shape(len) {
  if (jack_type == "fan3") cube([fan_w, len, fan_h], center=true);
  else if (jack_type == "dupont") cube([dupont_w, len, dupont_h], center=true);
  else intersection() {
    teardrop(jack_hole, len);
    if (jack_flat) translate([0, 0, jack_hole/2 - jack_flat_d + 10])
      cube([jack_hole+4, len+2, 20], center=true); // flat at the bottom
  }
}
module slot(w, h, len, r=1.5) {   // rounded slot through a wall along X
  rotate([0, 90, 0]) rotate([0,0,90]) linear_extrude(len, center=true)
    hull() for (x=[-w/2+r, w/2-r], y=[-h/2+r, h/2-r]) translate([x, y]) circle(r=r);
}

// ---------------------------------------------------------------- base
module base() {
  difference() {
    union() {
      difference() {
        translate([-wall, -wall, 0]) rbox(ow, od, oh, corner_r);
        translate([0, 0, floor_t]) cube([inner_w, inner_d, inner_h + 1]);
      }
      // glue collars behind DuPont sockets, so the housing has something to sit against
      // (sloped underneath, so it prints without support)
      if (jack_type == "dupont") for (i = [0 : ports-1]) hull() {
        translate([jack_x(i) - dupont_w/2 - 1.6, inner_d - dupont_collar, floor_t + jack_z - dupont_h/2 - 1.6])
          cube([dupont_w + 3.2, dupont_collar + eps, dupont_h + 3.2]);
        translate([jack_x(i) - dupont_w/2 - 1.6, inner_d - eps, floor_t + jack_z - dupont_h/2 - 1.6 - dupont_collar])
          cube([dupont_w + 3.2, eps, 1]);
      }
      // XIAO cradle: a pad with tabs at the corners (the left wall is the fourth side)
      if (mount == "cradle") translate([xiao_x - 0.3, usb_y - 8.75 - 0.3, floor_t - eps]) {
        cube([21.6, 18.1, xiao_lift + eps]);
        for (y = [-1.2, 18.1]) translate([4, y, 0]) cube([4, 1.2, xiao_lift + 2.5]);          // front and back tabs
        for (y = [-1.2, 18.1 - 4]) translate([21.6, y, 0]) cube([1.2, 5.2, xiao_lift + 2.5]); // right end
      }
      // perfboard standoffs
      if (mount == "perfboard") for (x = [0, pcb_hole_dx], y = [0, pcb_hole_dy])
        translate([pcb_x + (pcb_w-pcb_hole_dx)/2 + x, pcb_y + (pcb_d-pcb_hole_dy)/2 + y, floor_t - eps])
          cylinder(d=standoff_d, h=standoff_h + eps);
      // lid screw bosses hanging from the top, with a 45 degree cone under them
      // (hulled into the corner so the underside slopes and prints without support)
      for (p = boss_pos) hull() {
        translate([p[0], p[1], oh - boss_len]) cylinder(d=boss_d, h=boss_len);
        cx = p[0] < inner_w/2 ? -0.5 : inner_w;
        cy = p[1] < inner_d/2 ? -0.5 : inner_d;
        translate([cx, cy, oh - boss_len - 1.5*boss_d]) cube([0.5, 0.5, boss_len + 1.5*boss_d]);
      }
    }
    // standoff screw holes
    if (mount == "perfboard") for (x = [0, pcb_hole_dx], y = [0, pcb_hole_dy])
      translate([pcb_x + (pcb_w-pcb_hole_dx)/2 + x, pcb_y + (pcb_d-pcb_hole_dy)/2 + y, floor_t + 0.8])
        cylinder(d=screw_pilot, h=standoff_h + 1);
    // lid screw pilot holes
    for (p = boss_pos) translate([p[0], p[1], oh - 10]) cylinder(d=screw_pilot, h=11);
    // sensor jacks + engraved numbers below them
    for (i = [0 : ports-1]) {
      translate([jack_x(i), inner_d + wall/2 - (jack_type == "dupont" ? dupont_collar/2 : 0), floor_t + jack_z])
        jack_shape(wall + 2 + (jack_type == "dupont" ? dupont_collar : 0));
      // GND mark: seen from the back, pin 1 (GND) is the left end of the socket
      if (mark_gnd && jack_type != "gx12") translate([jack_x(i) + (jack_type == "dupont" ? dupont_w : fan_w)/2 + 2.2, inner_d + wall - 0.6, floor_t + jack_z])
        rotate([-90, 0, 0]) cylinder(d=1.8, h=1);
      translate([jack_x(i), inner_d + wall - 0.6, floor_t + jack_z + num_dz])
        rotate([90, 0, 180]) linear_extrude(1)
          text(str(i+1), size=5, font="Liberation Sans:style=Bold", halign="center", valign="center");
    }
    // USB-C
    translate([-wall/2, usb_y, floor_t + usb_z]) slot(usb_w, usb_h, wall + 2, 2.5);
    translate([-wall - 1 + usb_recess/2 + eps, usb_y, floor_t + usb_z]) slot(usb_w + 3, usb_h + 3, usb_recess + 2, 3);
    // Wi-Fi button and pump port on the right wall
    if (wifi_button) translate([inner_w + wall/2, button_y, floor_t + button_z]) rotate([0,0,90]) teardrop(button_d, wall + 2);
    if (pump_port)   translate([inner_w + wall/2, pump_y, floor_t + pump_z]) rotate([0,0,90]) jack_shape(wall + 2);
    // vent slots near the top of both side walls (the lid skirt covers them)
    for (side = [-wall/2, inner_w + wall/2], k = [0 : vent_n-1])
      translate([side, 14 + k * (inner_d - 28) / max(1, vent_n-1), oh - vent_dz])
        cube([wall + 2, 3, vent_h], center=true);
    // pockets for rubber feet
    if (feet) for (x = [6, inner_w-6], y = [6, inner_d-6]) translate([x, y, -eps]) cylinder(d=foot_d, h=0.8);
  }
}

// ---------------------------------------------------------------- lid
module sun_rays() {
  for (a = [0 : 45 : 359]) rotate(a) translate([7, -0.8]) square([4.5, 1.6]);
  difference() { circle(d=11); circle(d=8.6); }
}
module lid() {
  skirt_w = ow + 2*(skirt_gap + 1.6);
  difference() {
    union() {
      // top plate, a little wider on the left and right to hold the skirt
      translate([-wall - skirt_gap - 1.6, -wall, oh]) rbox(skirt_w, od, lid_t, corner_r);
      // skirts over the vents (left and right only, clear of the jacks and USB cable)
      for (x = [-wall - skirt_gap - 1.6, inner_w + wall + skirt_gap])
        translate([x, -wall + corner_r, oh - skirt_h]) cube([1.6, od - 2*corner_r, skirt_h + eps]);
      // lip that sits inside the walls, cut back at the corners for the bosses
      difference() {
        translate([fit, fit, oh - lip_h]) cube([inner_w - 2*fit, inner_d - 2*fit, lip_h + eps]);
        translate([fit + lip_t, fit + lip_t, oh - lip_h - 1]) cube([inner_w - 2*fit - 2*lip_t, inner_d - 2*fit - 2*lip_t, lip_h + 2]);
        corner_cut = boss_off + boss_d/2 + 1;
        for (x = [0, inner_w - corner_cut], y = [0, inner_d - corner_cut]) translate([x, y, oh - lip_h - 1]) cube([corner_cut, corner_cut, lip_h + 2]);
      }
      // tube that holds the photocell from inside
      translate([ldr_x, ldr_y, oh - 6]) cylinder(d=ldr_d + 3.2, h=6 + eps);
    }
    // photocell hole (head pokes up flush with the top)
    translate([ldr_x, ldr_y, oh - 7]) cylinder(d=ldr_d, h=lid_t + 8);
    if (sun_icon) translate([ldr_x, ldr_y, oh + lid_t - 0.6]) linear_extrude(1) sun_rays();
    // screw holes, countersunk
    for (p = boss_pos) translate([p[0], p[1], oh - 1]) {
      cylinder(d=lid_screw, h=lid_t + 2);
      translate([0, 0, 1 + lid_t - (lid_head - lid_screw)/2]) cylinder(d1=lid_screw, d2=lid_head, h=(lid_head - lid_screw)/2 + eps);
    }
    // name on the lid
    translate([label_x < 0 ? inner_w/2 + 18 : label_x, label_y < 0 ? inner_d/2 + 6 : label_y, oh + lid_t - 0.6]) linear_extrude(1)
      text("Plant Buddy", size=label_size, font="Liberation Sans:style=Bold", halign="center", valign="center");
  }
}

// ---------------------------------------------------------------- fit test
module fit_test() {
  difference() {
    cube([70, 22, wall]);
    translate([10, 11, wall/2]) rotate([90,0,0]) jack_shape(wall + 2);
    translate([28, 11, -1]) linear_extrude(wall + 2) offset(r=2.5) square([usb_w - 5, usb_h - 5], center=true);
    translate([43, 11, -1]) cylinder(d=ldr_d, h=wall + 2);
    translate([55, 11, -1]) cylinder(d=button_d, h=wall + 2);
    translate([65, 6, -1]) cylinder(d=screw_pilot, h=wall + 2);
    translate([65, 16, -1]) cylinder(d=lid_screw, h=wall + 2);
  }
}

// ---------------------------------------------------------------- ghost parts (preview only)
module ghosts() {
  px = pcb_x; py = pcb_y; pz = floor_t + standoff_h;
  if (mount == "cradle") {
    color("royalblue") translate([xiao_x, usb_y - 8.75, floor_t + xiao_lift]) cube([21, 17.5, 1]);
    color("silver") translate([xiao_x - 0.5, usb_y - 4.5, floor_t + usb_z - 1.6]) cube([7.5, 9, 3.2]);
  }
  if (mount == "perfboard") {
  color("darkgreen", 0.8) translate([px, py, pz]) cube([pcb_w, pcb_d, 1.6]);
  // XIAO in female headers, USB-C at the left edge
  color("black", 0.8) for (dy = [-7.6, 7.6]) translate([px + 1, usb_y + dy - 1.25, pz + 1.6]) cube([18, 2.5, 8.5]);
  color("royalblue") translate([px, usb_y - 8.75, pz + 1.6 + 8.5]) cube([21, 17.5, 1]);
  color("silver") translate([px - 1, usb_y - 4.5, floor_t + usb_z - 1.6]) cube([7.5, 9, 3.2]);
  }
  // ADS1115 module on headers (only needed for ports 2-5)
  if (ports > 2 || (ports > 1 && jack_type == "gx12")) color("purple", 0.9) translate([px + 34, py + 4, pz + 1.6 + 8.5]) cube([28, 17, 1.6]);
  if (ports > 2 || (ports > 1 && jack_type == "gx12")) color("black", 0.8) translate([px + 34, py + 4, pz + 1.6]) cube([2.5, 17, 8.5]);
  // jacks: thread through the wall, nut and body inside
  if (jack_type == "dupont") for (i = [0 : ports-1]) color("black") translate([jack_x(i), inner_d - 14/2 + wall, floor_t + jack_z]) cube([7.6, 14, 2.5], center=true);
  if (jack_type == "fan3") for (i = [0 : ports-1]) color("black") translate([jack_x(i), inner_d + wall/2 + 1, floor_t + jack_z]) cube([fan_w - 0.4, wall + 6, fan_h - 0.4], center=true);
  if (jack_type == "gx12") for (i = [0 : ports-1]) translate([jack_x(i), inner_d, floor_t + jack_z]) rotate([-90, 0, 0]) {
    color("silver") translate([0, 0, -18]) cylinder(d=11.5, h=18 + wall + 6);
    color("gray") translate([0, 0, -3]) cylinder(d=15, h=3, $fn=6);
    color("dimgray") translate([0, 0, wall]) cylinder(d=15, h=1.5);
  }
  // a sensor plug in port 1
  if (jack_type == "gx12") color("black", 0.9) translate([jack_x(0), inner_d + wall + 1.5, floor_t + jack_z]) rotate([-90,0,0]) cylinder(d=15.5, h=26);
  // photocell
  color("orangered") translate([ldr_x, ldr_y, oh - 3]) cylinder(d=5, h=3 + lid_t - 0.1);
  // USB-C cable end
  color("white", 0.9) translate([-wall - 22, usb_y - 6, floor_t + usb_z - 3.5]) cube([20, 12, 7]);
  if (wifi_button) color("red") translate([inner_w + wall, button_y, floor_t + button_z]) rotate([0, 90, 0]) cylinder(d=9, h=3);
}

// ---------------------------------------------------------------- pick the part
if (part == "base") base();
else if (part == "lid") translate([0, 0, oh + lid_t]) rotate([180, 0, 0]) lid();
else if (part == "fit_test") fit_test();
else if (part == "open") { color("tan") base(); ghosts(); }
else if (part == "exploded") { color("tan") base(); ghosts(); color("wheat") translate([0, 0, 30]) lid(); }
else { color("tan") base(); ghosts(); color("wheat", 0.55) lid(); }

