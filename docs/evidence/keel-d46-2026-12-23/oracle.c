#include <keel/keel.h>
#include <string.h>
int main(int argc, char **argv) {
    const char *v = kl_version_prerelease();
    return argc!=2 || !v || strcmp(v,argv[1]) || strcmp(kl_version_prerelease(),argv[1])
        || strcmp(kl_version(),KL_VERSION_STRING) || kl_version_number()!=KL_VERSION_NUMBER;
}
