"""Rasterize the maintained SVG icon sources for React Native without native dependencies."""
from pathlib import Path
import ctypes as C
rsvg=C.CDLL('librsvg-2.so.2');cairo=C.CDLL('libcairo.so.2');gobject=C.CDLL('libgobject-2.0.so.0')
rsvg.rsvg_handle_new_from_data.argtypes=[C.c_char_p,C.c_size_t,C.c_void_p];rsvg.rsvg_handle_new_from_data.restype=C.c_void_p
rsvg.rsvg_handle_render_cairo.argtypes=[C.c_void_p,C.c_void_p];cairo.cairo_image_surface_create.argtypes=[C.c_int,C.c_int,C.c_int];cairo.cairo_image_surface_create.restype=C.c_void_p
cairo.cairo_create.argtypes=[C.c_void_p];cairo.cairo_create.restype=C.c_void_p
cairo.cairo_scale.argtypes=[C.c_void_p,C.c_double,C.c_double];cairo.cairo_surface_write_to_png.argtypes=[C.c_void_p,C.c_char_p];cairo.cairo_destroy.argtypes=[C.c_void_p];cairo.cairo_surface_destroy.argtypes=[C.c_void_p];gobject.g_object_unref.argtypes=[C.c_void_p]
root=Path('mobile/assets/icons')
for source in root.glob('*.svg'):
 name=source.stem
 svg=source.read_bytes()
 handle=rsvg.rsvg_handle_new_from_data(svg,len(svg),None);surface=cairo.cairo_image_surface_create(0,96,96);ctx=cairo.cairo_create(surface);cairo.cairo_scale(ctx,4,4);rsvg.rsvg_handle_render_cairo(handle,ctx);cairo.cairo_surface_write_to_png(surface,str(root/(name+'.png')).encode());cairo.cairo_destroy(ctx);cairo.cairo_surface_destroy(surface);gobject.g_object_unref(handle)
