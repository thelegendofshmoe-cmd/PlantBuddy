// Plant Buddy mini sensor box: 2 DuPont sockets, the XIAO ESP32C3 in a cradle (no perfboard),
// photocell in the lid, USB-C on the left. About 55 x 49 x 27 mm.
// Same holes as the 2-port DuPont fit test. Every other setting is in plant_buddy_case.scad;
// change a size here to override it.
include <plant_buddy_case.scad>

inner_w = 50;  inner_d = 44;  inner_h = 22;
ports = 2;  jack_type = "dupont";  jack_pitch = 17.5;  jack_z = 9;  num_dz = 6;
mount = "cradle";  xiao_x = 0.8;  xiao_lift = 3;
usb_y = 17.25;  usb_z = 5.6;        // XIAO on the 3 mm pad: 3 + 1 (board) + 1.6 (half the port)
ldr_x = 36;  ldr_y = 18;
label_size = 4;  label_x = 25;  label_y = 34;
button_y = 22;  button_z = 8;
boss_len = 8;
vent_n = 4;  vent_dz = 6;  vent_h = 3;  skirt_h = 9;
