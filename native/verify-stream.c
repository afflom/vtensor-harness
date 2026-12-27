// stdin shares the verifier's open file description. The scan is sequential
// and single-use. Keep the inference mapping's page policy independent.
#include <fcntl.h>
#include <unistd.h>
int main(void) {
    int error = posix_fadvise(STDIN_FILENO, 0, 0, POSIX_FADV_SEQUENTIAL);
    if (!error) error = posix_fadvise(STDIN_FILENO, 0, 0, POSIX_FADV_NOREUSE);
    return error;
}
