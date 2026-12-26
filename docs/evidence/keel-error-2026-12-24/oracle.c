#include <keel/error.h>
#include <limits.h>
#include <stdio.h>
#include <string.h>
int main(void) {
    const int invalid[] = { INT_MIN, -99, -1, KL_ERR__COUNT, KL_ERR__COUNT + 1, INT_MAX };
    for (int i = 0; i < KL_ERR__COUNT; ++i) {
        if (kl_error_is_valid(i) != 1) return 1;
        puts(kl_strerror((KlError)i));
    }
    for (unsigned i = 0; i < sizeof invalid / sizeof *invalid; ++i)
        if (kl_error_is_valid(invalid[i]) != 0) return 2;
    return 0;
}
