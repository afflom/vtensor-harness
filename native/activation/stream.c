// The parent owns the open description. Only a complete regular-file stream
// can produce a receipt. All hashing and ISA dispatch belong to the same
// pinned upstream BLAKE3 library used to produce the browser verifier.
#include "blake3.h"
#include "blake3_impl.h"
#include <errno.h>
#include <fcntl.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/stat.h>
#include <unistd.h>

int main(void) {
    const int fd = STDIN_FILENO;
    struct stat st;
    if (fstat(fd, &st) || !S_ISREG(st.st_mode) || st.st_size < 0 || st.st_blksize < 1 ||
        lseek(fd, 0, SEEK_CUR) != 0) return EXIT_FAILURE;
    if (posix_fadvise(fd, 0, 0, POSIX_FADV_SEQUENTIAL) ||
        posix_fadvise(fd, 0, 0, POSIX_FADV_NOREUSE)) return EXIT_FAILURE;
    // Feed a complete group of SIMD chunks or a filesystem transfer block,
    // whichever is wider. The upstream library also accepts partial reads.
    size_t width = blake3_simd_degree() * BLAKE3_CHUNK_LEN;
    if ((size_t)st.st_blksize > width) width = (size_t)st.st_blksize;
    unsigned char *input = malloc(width);
    if (!input) return EXIT_FAILURE;
    blake3_hasher hash;
    blake3_hasher_init(&hash);
    off_t total = 0;
    while (1) {
        ssize_t n = read(fd, input, width);
        if (n < 0 && errno == EINTR) continue;
        if (n < 0 || n > st.st_size - total) { free(input); return EXIT_FAILURE; }
        if (!n) break;
        blake3_hasher_update(&hash, input, (size_t)n);
        total += n;
    }
    free(input);
    if (total != st.st_size) return EXIT_FAILURE;
    unsigned char digest[BLAKE3_OUT_LEN];
    blake3_hasher_finalize(&hash, digest, sizeof digest);
    printf("%" PRIdMAX " ", (intmax_t)total);
    for (size_t i=0; i < sizeof digest; i++) printf("%02x", (unsigned)digest[i]);
    putchar('\n');
    return (fflush(stdout) || ferror(stdout)) ? EXIT_FAILURE : EXIT_SUCCESS;
}
