/* Only the simplified libpng API is used. No longjmp can cross into Rust. */
#define _GNU_SOURCE
#include <fcntl.h>
#include <png.h>
#include <stdint.h>
#include <string.h>
#include <sys/resource.h>
#include <zlib.h>

#if __has_include(<webp/encode.h>)
#include <webp/encode.h>
#else
/* Stable scalar C entry points of libwebp.so.7 on runtime-only Ubuntu.
 * No private structure layouts or ABI version constants are replicated. */
extern size_t WebPEncodeLosslessRGBA(const uint8_t *, int, int, int, uint8_t **);
extern void WebPFree(void *);
extern int WebPGetEncoderVersion(void);
#endif

static int cap(int resource, rlim_t limit) {
    struct rlimit current;
    if (getrlimit(resource, &current) != 0) return 0;
    if (current.rlim_cur <= limit) return 1;
    current.rlim_cur = limit;
    return setrlimit(resource, &current) == 0;
}

int pm_start(void) {
    return cap(RLIMIT_AS, 384 * 1024 * 1024) && cap(RLIMIT_CPU, 15)
        && cap(RLIMIT_CORE, 0) && WebPGetEncoderVersion() > 0;
}

int pm_input_flags(void) {
    return O_NOFOLLOW | O_NONBLOCK | O_NOCTTY;
}

uint32_t pm_crc(const uint8_t *data, size_t len) {
    return (uint32_t)crc32_z(0, data, len);
}

/* Rust owns all slices. PNG_IMAGE_SIZE is evaluated only after dimensions
 * have matched the caller's bounded buffer geometry. */
int pm_decode(const uint8_t *png, size_t len, uint32_t w, uint32_t h,
              uint8_t *rgba, size_t cap) {
    png_image image = { .version = PNG_IMAGE_VERSION };
    int ok = png_image_begin_read_from_memory(&image, png, len);
    image.format = PNG_FORMAT_RGBA;
    ok = ok && image.width == w && image.height == h &&
         PNG_IMAGE_SIZE(image) == cap &&
         png_image_finish_read(&image, NULL, rgba, 0, NULL) &&
         image.warning_or_error == 0;
    png_image_free(&image);
    return ok;
}

/* Rust provides both buffers. The encoder owns only intermediate state. */
size_t pm_encode(const uint8_t *rgba, size_t len, uint32_t w, uint32_t h,
                 uint8_t *out, size_t cap, int webp) {
    if (w == 0 || h == 0 || w > 2048 || h > 2048 ||
        (size_t)w * h * 4 != len) return 0;
    if (webp) {
        uint8_t *owned = NULL;
        size_t n = WebPEncodeLosslessRGBA(rgba, (int)w, (int)h,
                                          (int)w * 4, &owned);
        if (n && n <= cap && owned) memcpy(out, owned, n);
        else n = 0;
        WebPFree(owned);
        return n;
    }
    png_image image = { .version = PNG_IMAGE_VERSION, .width = w,
                        .height = h, .format = PNG_FORMAT_RGBA };
    png_alloc_size_t size = cap;
    int ok = png_image_write_to_memory(&image, out, &size, 0, rgba, 0, NULL);
    png_image_free(&image);
    return ok && size <= cap ? size : 0;
}
