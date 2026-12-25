#include <keel/keel.h>
#include <keel/timer.h>
#include <assert.h>
#include <stdint.h>
static KlEventCtx ctx;
static int64_t current, child, future;
static int calls;
static int (*const pending)(const KlEventCtx *, int64_t) = kl_timer_is_pending;
static void tick(void *unused) {
    (void)unused;
    assert(pending(&ctx, current) == 0);
    assert(pending(&ctx, future) == 1);
    if (++calls == 1) {
        child = kl_timer_add(&ctx, 0, tick, NULL);
        assert(child >= 0 && pending(&ctx, child) == 1);
    } else {
        assert(calls == 2 && pending(&ctx, child) == 0);
    }
}
int main(void) {
    KlAllocator a = kl_allocator_default();
    assert(kl_event_ctx_init(&ctx, &a) == 0);
    assert(pending(NULL, 0) == 0 && pending(&ctx, 0) == 0);
    int64_t ids[40];
    for (int i=0;i<40;i++) {
        ids[i] = kl_timer_add(&ctx, UINT64_MAX, tick, NULL);
        assert(ids[i] >= 0);
    }
    for (int i=1;i<40;i+=2) assert(kl_timer_cancel(&ctx, ids[i]) == 0);
    for (int i=0;i<40;i++) assert(pending(&ctx, ids[i]) == (i%2 == 0));
    future = ids[16];
    current = kl_timer_add(&ctx, 0, tick, NULL);
    assert(current >= 0 && pending(&ctx,current) == 1);
    assert(!pending(NULL,current) && !pending(&ctx,-1) && !pending(&ctx, INT64_MAX));
    assert(kl_timer_fire(&ctx) == 1 && calls == 1);
    assert(pending(&ctx, child) == 1 && pending(&ctx, current) == 0);
    assert(kl_timer_fire(&ctx) == 1 && calls == 2);
    assert(pending(&ctx,child) == 0 && kl_timer_cancel(&ctx,child) == -1);
    for (int i=0;i<40;i+=2) assert(kl_timer_cancel(&ctx,ids[i]) == 0);
    assert(!pending(&ctx,future) && kl_timer_fire(&ctx) == 0);
    kl_event_ctx_free(&ctx);
    return 0;
}
