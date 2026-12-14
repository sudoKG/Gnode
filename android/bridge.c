#include <jni.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <dlfcn.h>
#include <unistd.h>
#include <android/log.h>

// Node rewrites argv in place. Keep its strings contiguous and outside JVM memory.
JNIEXPORT jint JNICALL Java_org_gnode_mobile_Engine_start(JNIEnv *env, jclass cls,
        jstring entry, jstring root, jstring lib, jint fd) {
    void *node = dlopen("libnode.so", RTLD_NOW | RTLD_GLOBAL);
    if (!node) {
        __android_log_print(ANDROID_LOG_ERROR, "Gnode", "%s", dlerror());
        return -1;
    }
    int (*start)(int, char **) = (int (*)(int, char **))dlsym(node, "_ZN4node5StartEiPPc");
    if (!start) return -2;
    char channel[32];
    snprintf(channel, sizeof(channel), "%d", fd);
    const char *args[] = { "node", (*env)->GetStringUTFChars(env, entry, NULL),
        (*env)->GetStringUTFChars(env, root, NULL), (*env)->GetStringUTFChars(env, lib, NULL), channel };
    size_t n = 0;
    for (int i=0; i<5; i++) n += strlen(args[i])+1;
    char *memory = malloc(n);
    if (!memory) return -3;
    char *argv[6] = {0};
    size_t pos = 0;
    for (int i=0; i<5; i++) {
        argv[i] = strcpy(memory+pos, args[i]);
        pos += strlen(args[i])+1;
    }
    (*env)->ReleaseStringUTFChars(env, entry, args[1]);
    (*env)->ReleaseStringUTFChars(env, root, args[2]);
    (*env)->ReleaseStringUTFChars(env, lib, args[3]);
    setenv("TMPDIR", argv[2], 1);
    setenv("HOME", argv[2], 1);
    int rc = start(5, argv);
    free(memory);
    return rc;
}
