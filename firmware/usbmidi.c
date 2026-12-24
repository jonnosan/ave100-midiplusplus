/* AVE-100 V1.2.0 USB-MIDI mode, SysEx monitor, MIDI-note guide, panel control by Control Change, and the looper and
 * echo following MIDI clock, and harmony voices following MIDI chords: our own code, linked at 0x23E28 in ITCM
 * Built by build.py. */
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;
typedef signed int s32;

#define U8(a) (*(volatile u8 *)(a))
#define U32(a) (*(volatile u32 *)(a))
#define P ((volatile u8 *)0x20001340) /* panel state */
#define SCALE P[0]                    /* 1 = Chromatic */
#define KEYSW P[4]                    /* 1 = KeyLearn */
#define KL_STATE P[15]                /* KeyLearn display state */
#define KL_NOTE P[16]
#define KL_BLUE P[17]
#define F32(a) (*(volatile float *)(a))
#define SHIFT_LOW F32(0x2D10)  /* the shifter's limits, in the code's RAM; stock 0.9357 and 1.0687 */
#define SHIFT_HIGH F32(0x2D14)
#define ENDPTCTRL1 U32(0x402E01C4)
#define PORTSC U32(0x402E0184) /* bit 7: suspended, which is all an unplugged cable shows */

struct ep_init { u16 size; u8 addr, type, zlt, interval; };
struct ep_done { u8 *buf; u32 len; u8 setup; };
struct ep_cb { u32 fn, param; };

#define stock_usb_start ((void (*)(void))0x1A901)
#define stock_usb_event ((int (*)(void *, u32, void *))0x12529)
#define stock_usb_speed ((int (*)(u32, u8 *))0x12DE1) /* 2 = high speed */
#define stock_ep_open ((int (*)(void *, const struct ep_init *, const struct ep_cb *))0x14931)
#define stock_ep_close ((int (*)(void *, u32))0x13319)
#define stock_recv ((int (*)(void *, u32, void *, u32))0x14AB1)
#define stock_send ((int (*)(void *, u32, void *, u32))0x14AD1)
#define stock_flash_write ((void (*)(u32, const void *, u32))0x1A1A1) /* offset, data, length */
#define stock_spi_read ((void (*)(u32, u32, void *, u32))0x17419)
#define stock_delay_us ((void (*)(u32, u32))0xFC29)
#define stock_meter ((void (*)(float, float))0x26B9)
#define stock_snap ((float (*)(float *))0x5F31)
#define stock_panel ((void (*)(void))0x1E169)
#define stock_redraw ((void (*)(u32))0x1EE09)  /* 1 = the key lights */
#define stock_draw ((void (*)(void))0x1E819)    /* draws what stock_redraw asked for */
#define stock_event ((void (*)(const u8 *))0x1E479) /* a button or switch: the address of its event number */
#define stock_value ((void (*)(const u32 *))0x1E211) /* a knob or pad: the address of 02CCvvvv */
#define stock_erase ((void (*)(u32))0x19E21)         /* 4 KB of flash, by offset */
#define stock_flexspi ((int (*)(u32, struct transfer *))0x82B1)
#define stock_light ((void (*)(u32, u32, u32, u32, u32))0x15FA1) /* light, blink, rate, on, colour */
/* The looper: the panel's state is P[11]; the audio engine takes its copy, fades and switches. */
#define LOOP P[11]                   /* 0 empty, 1 recording, 2 playing, 3 overdubbing, 4 stopped */
#define LOOP_FADING U8(0x20002F66)
#define LOOP_IS U8(0x20002F67)       /* what the engine is doing */
#define LOOP_ASK U8(0x20002F68)      /* what it is asked to do */
#define LOOP_POS U32(0x20002F80)
#define LOOP_LEN U32(0x20002F84)
/* The echo: two lines of ECHO_MAX samples, one index, a length fixed in the code. */
#define ECHO_LEVEL U32(0x20000044)   /* the Echo knob as a float; the echo smooths it */
#define ECHO_POS U32(0x2001D050)
#define ECHO_A ((volatile u32 *)0x800A3AF0)
#define ECHO_B ((volatile u32 *)0x800B4C80)
#define ECHO_MAX 17508               /* 397 ms */
#define BEAT 24                      /* MIDI clocks to a quarter note */
#define LOST 22050                   /* samples (0.5 s) without a clock: it has stopped */
#define FADE 256                     /* the looper's fade out before it changes what it does */
#define FLEXSPI 0x402A8000

struct transfer { u32 addr; u8 port, type, seq, seqs; const void *data; u32 size; };

/* The code is one run in ITCM, kept in three pieces of the image (build.py places them): the start-up table copies the
 * first, hook_usb the second and the third. The third lies after the end of the stock image, so it is there only if the
 * loader wrote a longer file: hook_usb checks its sum, and without it the box stays stock (no MIDI mode). So all that
 * runs outside MIDI mode (the six hooks, which come first below) must be in the first two. */
#define PART2_FROM ((const volatile u32 *)0x600353F8)
#define PART2_TO ((volatile u32 *)0x24590)
#define PART2_WORDS 258
#define PART3_FROM ((const volatile u32 *)0x60081E00) /* image offset 0x71E00 */
#define PART3_TO ((volatile u32 *)0x24998)
#define PART3_WORDS 2048 /* the last one makes the sum of all come to MAGIC */

#define stock_shift ((void (*)(float *, float *, float))0x59E9) /* the harmony's pitch shifter: in, out, ratio */
struct three { u32 w[3]; };                  /* copied whole: a few instructions, every sample */
#define SHIFT_W ((struct three *)0x2000029C) /* its state: write index, last ratio, splice fade ... */
#define SHIFT_R ((struct three *)0x2000303C) /* ... and the read positions */
#define SUNG_HZ F32(0x20008834)              /* the pitch detector's */
#define CORRECTION F32(0x20000104)           /* the ratio Auto-Tune applies to the voice the harmony is fed */
#define VOICES 3

#define SCRATCH_AT 0x2001DA00 /* 256 bytes left free for the host: data and small routines for poke and call */

#define KEYS 0x803F /* the seven key buttons: C = bit 15, D E F G A B = bits 0 to 5 */
#define D_AND_A 0x11
#define CHANNEL 8 /* until SysEx op 5 sets another */
#define FLAG_AT 0x112000 /* a flash sector the app never uses: {MAGIC, 1 = MIDI mode}, two blank words, then the
                            channel records, appended one per change */
#define FLAG ((const volatile u32 *)(0x60000000 + FLAG_AT))
#define MAGIC 0x494D5641 /* "AVMI" */
#define RECORD 0x00006863 /* "ch", then the channel 0-15 and its complement */
#define RECORDS 4         /* the first record's word */
#define SLOTS 13          /* controls where the latest value wins; CC 30, the looper, is queued instead */
#define HOLD 200 /* panel loops of 10 ms: 2 s */
#define PHRASE 13230 /* samples: 0.3 s */
#define MAXDATA 256
#define HEADER 0x56417DF0 /* F0 7D 41 56 */
#define DEVICE_LEN 18
#define CONFIG_LEN 101

static struct state {
    u8 rx[512];
    u8 tx[704];
    u8 msg[528];
    u8 desc[104]; /* the USB hardware reads descriptors from here */
    void *dev;
    volatile u32 midi, open, ready, sending;
    u32 n, tn, tk;
    float hi, lo, last_in, ratio, stock_low, stock_high;
    volatile float hz;
    volatile u32 sib, count, age;
    int bend;
    u8 held[8];
    u32 was;
    u32 flag[2], save;
    u32 channel;          /* 0-15 */
    u32 ours, next;       /* may the sector be written; the next free record's word */
    volatile u8 pend[SLOTS], queue[16]; /* pend: value + 1, 0 = none */
    volatile u32 head, tail;
    struct follow {
        volatile u32 t;              /* samples since power-on */
        volatile u32 beats, note;    /* CC 104: beats to the bar, 0 off; CC 105: the echo's note value, 0 off */
        u32 ring[BEAT];              /* when the last 24 clocks came */
        volatile u32 n, last, seen;  /* clocks so far; when the last one came; that or a Start or Continue */
        u32 ref_t, ref_n;            /* where the tempo is measured from */
        float spc;                   /* samples a clock, 0 unknown */
        volatile u32 run;            /* started and not stopped */
        s32 count, origin;           /* clocks since Start; where the loop's first bar line was */
        volatile u32 arm, fire;      /* waiting for a clock; to be done by the audio interrupt at its next sample */
        volatile u32 rec, ending, end_at; /* recording from a bar line; its end is waiting; at this sample */
        u32 rec_t, rec_n, end_clocks;
        volatile u32 loop, held, redraw; /* clocks in the loop, 0 unknown; stopped by MIDI; the light is stale */
        volatile s32 nudge;          /* samples to move the loop by when it next comes round */
        u32 lit;
        volatile u32 len, phase;     /* the echo's length, 0 stock; changing it */
        u32 next, at, cand, age;
    } f;
    volatile u32 gen; /* counts changes of the sounding note ... */
    u32 used, heard;  /* ... the count the octave was chosen for, and when it was last used */
} *const g = (struct state *)0x2001D100;
_Static_assert(sizeof(struct state) <= SCRATCH_AT - 0x2001D100 && SCRATCH_AT + 256 <= 0x2001D098 + 0xC00, "RAM");

/* Harmony from MIDI chords, its own state after the host's 256 bytes; zero from start-up like all of it. The USB
 * interrupt writes on, hz, note, age and held; the audio interrupt writes the rest. */
static struct chords {
    volatile u32 held; /* voices with their key down */
    u32 order;         /* counts notes on and off: which voice to take */
    float mix;         /* 0 the stock harmony .. 1 the chord */
    u32 seen;          /* when a sample was last made, by g->f.t */
    struct voice {
        volatile u32 on;
        volatile float hz; /* of the note */
        u32 note, age;
        float ratio, gain, folded, aim; /* the last fold: the note's hz it was for, and the ratio it chose */
        struct three w, r; /* this voice's shifter state, while the stock's own is put aside */
    } v[VOICES];
} *const c = (struct chords *)(SCRATCH_AT + 256);
_Static_assert(SCRATCH_AT + 256 + sizeof(struct chords) <= 0x2001D098 + 0xC00, "RAM");

#define ON (g->midi && KEYSW == 1 && SCALE == 1)

/* Descriptors and note table, kept in the code section: build.py takes only that. */
__asm__(".text\n.p2align 2\n"
        "notes: .float 130.8128, 138.5913, 146.8324, 155.5635, 164.8138, 174.6141\n"
        ".float 184.9972, 195.9977, 207.6523, 220.0, 233.0819, 246.9417\n"
        "device: .byte 18,1,0,2,0,0,0,64, 0x83,4, 0,0xA1, 0,1, 1,2,0,1\n"
        "config: .byte 9,2,101,0,2,1,0,0xC0,0x32\n"
        ".byte 9,4,0,0,0,1,1,0,0,  9,0x24,1,0,1,9,0,1,1\n"          /* audio control, no units */
        ".byte 9,4,1,0,2,1,3,0,0,  7,0x24,1,0,1,65,0\n"             /* MIDI streaming */
        ".byte 6,0x24,2,1,1,0,  6,0x24,2,2,2,0\n"                   /* in jacks: embedded 1, external 2 */
        ".byte 9,0x24,3,1,3,1,2,1,0,  9,0x24,3,2,4,1,1,1,0\n"       /* out jacks: embedded 3, external 4 */
        ".byte 9,5,0x01,2,64,0,0,0,0,  5,0x25,1,1,1\n"
        ".byte 9,5,0x81,2,64,0,0,0,0,  5,0x25,1,1,3\n"
        /* CC number and highest value taken, in the order they are applied: pads, knobs, scale, key mode before key */
        "ccs: .byte 24,127, 25,127, 20,127, 21,127, 22,127, 23,127, 28,1, 27,2, 103,2, 26,6, 29,3, 31,2, 102,127\n"
        ".p2align 2\n");
extern const u8 ccs[2 * SLOTS];
extern const float notes[12];
extern const u8 device[DEVICE_LEN], config[CONFIG_LEN];
#define OUT_SIZE 77 /* where config holds the two packet sizes */
#define IN_SIZE 91

__attribute__((noinline)) static void chord_off(void)
{
    for (u32 i = 0; i < VOICES; i++)
        c->v[i].on = 0;
    c->held = 0;
}

static void silence(void)
{
    g->count = 0;
    g->hz = 0;
    chord_off();
}

__attribute__((noinline)) static void mode_start(void);
__attribute__((noinline)) static void command(void);
__attribute__((noinline)) static void apply_controls(void);
__attribute__((noinline)) static void audio_tick(void);
__attribute__((noinline)) static void follow_panel(void);
__attribute__((noinline)) static int looper_press(u32 event);
__attribute__((noinline)) static void chord(float *in, float *out, float ratio);

/* J1, instead of the stock USB start. The audio interrupt is already running here, but it cannot reach hook_snap before
 * the limits are saved: correction stays at 0 until the parameter task starts. */
__attribute__((used)) void hook_usb(void)
{
    g->stock_low = SHIFT_LOW;
    g->stock_high = SHIFT_HIGH;
    for (u32 i = 0; i < PART2_WORDS; i++)
        PART2_TO[i] = PART2_FROM[i];
    u32 sum = 0;
    for (u32 i = 0; i < PART3_WORDS; i++) {
        u32 w = PART3_FROM[i];
        PART3_TO[i] = w;
        sum += w;
    }
    __asm__ volatile("dsb\n isb" ::: "memory");
    if (sum == MAGIC)
        mode_start();
    stock_usb_start();
}

/* E1 reduced: every sample, watch for consonants. */
__attribute__((used)) void hook_sample(float l, float r)
{
    float d = l - g->last_in;
    g->last_in = l;
    g->hi += 0.0045f * (d * d - g->hi);
    g->lo += 0.0045f * (l * l - g->lo);
    g->sib = g->hi > 0.35f * g->lo;
    g->f.t++;
    if (g->midi) /* before the echo and the looper in this same sample; touches nothing unless one of them is on */
        audio_tick();
    stock_meter(l, r);
}

/* E3, every sample while correcting: note / voice in the octave nearest the voice. That octave is then kept through the
 * phrase, so that vibrato near the halfway point does not flip it: until a new note, PHRASE samples with no pitch, or a
 * shift of more than about 9 semitones. */
__attribute__((used)) float hook_snap(float *p)
{
    u32 on = ON;
    float high = on ? 1.7f : g->stock_high; /* 9.2 semitones each way; the limits are used straight after this */
    if (SHIFT_HIGH != high) {
        SHIFT_HIGH = high;
        SHIFT_LOW = on ? 0.5882353f : g->stock_low;
    }
    if (!on)
        return stock_snap(p);
    u32 gen = g->gen; /* before the note: one that changes under us is then seen as new next sample */
    float v = p[2], t = g->count || g->age < HOLD ? g->hz : 0;
    if (t <= 0 || g->sib || !(v > 40.0f))
        return 1.0f;
    float r = t / v;
    while (r >= 1.4142135f)
        r *= 0.5f;
    while (r < 0.7071068f)
        r *= 2.0f;
    if (gen == g->used && g->f.t - g->heard < PHRASE) {
        float k = r; /* the octave of it nearest the last ratio: this follows the voice, octaves and all */
        if (g->ratio > 1.4142135f * k)
            k *= 2.0f;
        else if (g->ratio < 0.7071068f * k)
            k *= 0.5f;
        if (k < 1.682f && k > 0.5946f)
            r = k;
    }
    g->used = gen;
    g->heard = g->f.t;
    g->ratio = r;
    return r;
}

/* J8, instead of the panel's call for a real button or switch: a Recorder press may have to wait for a bar line. */
__attribute__((used)) void hook_event(const u8 *e)
{
    if (g->midi && looper_press(*e))
        return;
    stock_event(e);
}

/* J3, in place of the harmony's call of the shifter (audio interrupt, every sample while the harmony is a third): with
 * no chord key down it is the stock call. */
__attribute__((used)) void hook_shift(float *in, float *out, float ratio)
{
    if (g->midi && (c->held || c->mix > 0))
        chord(in, out, ratio);
    else
        stock_shift(in, out, ratio);
}

/* E4 and J6, every 10 ms: the mode flag, a waiting command, the note's end, the lights. */
__attribute__((used)) void hook_panel(void)
{
    if (g->save) { /* in the task that makes all the stock settings writes, so never at the same time as one */
        g->save = 0;
        stock_flash_write(FLAG_AT, g->flag, 8);
    }
    if (g->midi) {
        if (PORTSC & 0x80) {
            silence();
            g->bend = 0;
        }
        __asm__ volatile("cpsid i");
        if (!g->count && g->age < HOLD)
            g->age++;
        __asm__ volatile("cpsie i");
        apply_controls();
        follow_panel();
        if (g->ready && g->open && !g->sending) {
            command();
            g->n = 0;
            __asm__ volatile("" ::: "memory");
            g->ready = 0;
        }
    }
    if (ON) {
        u32 note = 12, blue = !g->count;
        if (g->hz > 0 && (g->count || g->age < HOLD))
            note = g->held[g->count ? g->count - 1 : 0] % 12;
        KL_NOTE = (u8)note;
        KL_BLUE = (u8)blue;
        KL_STATE = 10; /* drawn in state 10, where the light is steady ... */
        stock_redraw(1);
        stock_draw(); /* every loop, so that no other redraw leaves it blinking; a lit key is sent again each time (0.8 ms, worked out) */
        if (U32(0x20002CE8) != 1) /* ... and left in 9, where key buttons do nothing. 10 also ends a KeyLearn that is running */
            KL_STATE = 9;
        U32(0x20002878) = 0; /* the timer that would move 9 on to 10 */
        g->was = 1;
    } else if (g->was) {
        g->was = 0;
        KL_BLUE = 0;
        if (KEYSW == 1)
            KL_STATE = 0; /* back to KeyLearn, waiting for a key press */
        stock_redraw(1);
    }
    stock_panel();
}

static u32 packet(void)
{
    u8 speed = 0;
    stock_usb_speed(2, &speed);
    return speed == 2 ? 512 : 64;
}

static u32 record(u32 channel)
{
    return RECORD | channel << 16 | (channel ^ 255) << 24;
}

static void retune(void)
{
    float x = (float)g->bend * (0.11552453f / 8192); /* 2 semitones, natural log */
    g->hz = notes[g->held[g->count - 1] % 12] * (1.0f + x + 0.5f * x * x);
}

/* USB interrupt: nothing of the panel's is touched here, only noted for the panel loop. */
static void control(u32 cc, u32 v)
{
    struct follow *f = &g->f;
    if (cc == 104) { /* looper follows the clock: 0 off, 1 to 16 beats to the bar, 64 and up is on with 4 */
        if (v <= 16 || v >= 64)
            f->beats = v >= 64 ? 4 : v;
        if (!v)
            f->arm = f->fire = f->rec = f->ending = f->nudge = 0;
        return;
    }
    if (cc == 105) { /* echo time from the clock: 0 off, 1/4, dotted 1/8, 1/8, 1/8 triplet, 1/16 */
        if (v <= 5)
            f->note = v;
        return;
    }
    if (cc == 30) { /* looper: each press counts; with 16 waiting a new one is dropped */
        if (v >= 1 && v <= 3 && g->head - g->tail < 16) {
            g->queue[g->head & 15] = (u8)v;
            g->head++;
        }
        return;
    }
    for (u32 i = 0; i < SLOTS; i++)
        if (ccs[2 * i] == cc && v <= ccs[2 * i + 1])
            g->pend[i] = (u8)(v + 1);
}

static void forget_controls(void)
{
    for (u32 i = 0; i < SLOTS; i++)
        g->pend[i] = 0;
    g->head = g->tail = 0;
}

static void follow_off(void)
{
    struct follow *f = &g->f;
    f->beats = f->note = f->run = f->arm = f->fire = f->rec = f->ending = f->held = f->nudge = 0;
}

static void ask(u32 state)
{
    LOOP = (u8)state;
    LOOP_ASK = (u8)state; /* the stock task copies the first to the second only every few ms */
    g->f.redraw = 1;
}

/* Where the take ends: whole bars by the measured tempo from where it began. If the tempo changed during the take that
 * would be wrong, so then: from the latest clock on. */
static void aim(void)
{
    struct follow *f = &g->f;
    if (!(f->spc > 0))
        f->end_at = f->t + 0x40000000;
    else if (f->ref_n <= f->rec_n)
        f->end_at = f->rec_t + (u32)(f->spc * (float)f->end_clocks + 0.5f);
    else {
        s32 left = f->origin + (s32)f->end_clocks - f->count;
        f->end_at = f->last + (u32)(f->spc * (float)(left > 0 ? left : 0) + 0.5f);
    }
}

/* A clock of a running transport. */
static void beat_clock(void)
{
    struct follow *f = &g->f;
    s32 bar = (s32)(f->beats * BEAT), loop = (s32)f->loop, since = f->count - f->origin;
    if (!bar)
        return;
    u32 a = f->arm;
    if (a && (a == 3 || (a == 4 ? since % (loop ? loop : bar) : f->count % bar) == 0)) {
        if (a == 1) {
            f->origin = f->count;
            f->rec_n = f->n;
        } else if (a == 2) {
            f->origin = f->count;
        }
        f->arm = 0;
        f->fire = a == 1 ? 1 : a == 3 ? 3 : 2;
        return;
    }
    if (f->ending)
        aim();
    /* a loop of whole bars: is it where the clock says? Its own clock and the master's are two crystals. */
    if (loop && LOOP == 2 && LOOP_IS == 2 && !LOOP_FADING && since % loop == 0) {
        s32 len = (s32)LOOP_LEN, err = (s32)LOOP_POS + FADE;
        if (err > len / 2)
            err -= len;
        if (err < 2205 && err > -2205) /* further out than 50 ms it is another tempo: left alone */
            f->nudge = err > 16 ? (err > 32 ? -32 : -err) : err < -16 ? (err < -32 ? 32 : -err) : 0;
    }
}

/* System real time and song position, from the USB interrupt. */
static void transport(u32 status, u32 value)
{
    struct follow *f = &g->f;
    u32 t = f->t, st = LOOP;
    if (status == 0xF8) {
        if (t - f->last > LOST)
            f->n = f->spc = 0;
        f->last = f->seen = t;
        u32 n = f->n, i = n % BEAT;
        if (!n) {
            f->ref_t = t;
            f->ref_n = 0;
        } else {
            f->spc = (float)(t - f->ref_t) / (float)(n - f->ref_n);
            if (n - f->ref_n >= 2 * BEAT) {
                float beat = (float)(t - f->ring[i]) / BEAT, d = beat - f->spc;
                if (d > 0.01f * f->spc || -d > 0.01f * f->spc || n - f->ref_n > 256 * BEAT) {
                    f->ref_t = f->ring[i]; /* another tempo: measure from a beat ago */
                    f->ref_n = n - BEAT;
                    f->spc = beat;
                }
            }
        }
        f->ring[i] = t;
        f->n = n + 1;
        if (f->run) {
            f->count++;
            beat_clock();
        }
    } else if (status == 0xF2) {
        f->count = (s32)value * 6 - 1;
        f->rec = 0; /* a jump: a take running has lost its bar lines */
        if (f->ending) {
            f->end_clocks = 0;
            f->end_at = t;
        }
    } else if (status == 0xFA || status == 0xFB) {
        f->run = 1;
        f->seen = t;
        if (status == 0xFA) {
            f->count = -1;
            f->origin = 0;
            f->nudge = 0;
            f->rec = 0;
            if (f->ending) {
                f->end_clocks = 0; /* cut short: not whole bars */
                f->end_at = t;
            }
        }
        if (!f->beats)
            return;
        if (status == 0xFA && (st == 2 || st == 3 || (st == 4 && f->held))) {
            f->held = 1;
            f->arm = 3; /* from the top at the first clock */
            f->fire = 0;
            ask(4);
        } else if (status == 0xFB && st == 4 && f->held) {
            f->arm = 4; /* from the top when the loop would next begin */
        }
    } else if (status == 0xFC) {
        f->run = 0;
        if (!f->beats)
            return;
        f->arm = f->fire = f->nudge = f->rec = 0;
        if (f->ending || st == 2 || st == 3) { /* an end still waiting is made now: not whole bars */
            if (f->ending)
                f->loop = f->ending = 0;
            f->held = 1;
            ask(4);
        }
    }
}

/* A Recorder press (08), double (1F) or long (1E), real or by CC 30. 1: dealt with here; 0: the stock handler's. */
__attribute__((noinline)) static int looper_press(u32 event)
{
    struct follow *f = &g->f;
    int mine = 0;
    if (event != 0x08 && event != 0x1E && event != 0x1F)
        return 0;
    __asm__ volatile("cpsid i");
    u32 st = LOOP;
    if (event != 0x08) { /* stop and clear act at once, and nothing stays waiting for a bar line */
        f->arm = 0;
        if (st == 1 && f->rec) {
            /* the press that came before this one was taken for a bar line, so the stock handler is still recording
             * and would ignore it: do what it would have done, stop or clear */
            f->rec = f->ending = 0;
            ask(event == 0x1E ? 0 : 4);
            mine = 1;
        }
    } else if (f->arm || f->fire) { /* pressed again: not after all */
        f->arm = f->fire = 0;
        f->redraw = 1;
        mine = 1;
    } else if (f->beats && st == 1 && f->rec) {
        s32 bar = (s32)(f->beats * BEAT);
        if (f->ending) {
            f->ending = 0; /* carry on recording */
        } else {
            f->end_clocks = (u32)(((f->count - f->origin) / bar + 1) * bar);
            aim();
            f->ending = 1;
        }
        f->redraw = 1;
        mine = 1;
    } else if (f->beats && f->run && f->t - f->seen <= LOST && (st == 0 || st == 4)) {
        f->arm = st ? 2 : 1;
        mine = 1;
    }
    __asm__ volatile("cpsie i");
    return mine;
}

/* Every sample, in the audio interrupt: what has to happen on time, and the echo's length. */
__attribute__((noinline)) static void audio_tick(void)
{
    struct follow *f = &g->f;
    __asm__ volatile("cpsid i"); /* against a Stop or a press arriving half-way */
    u32 fire = f->fire, st = LOOP;
    if (fire) {
        if (st != (fire == 1 ? 0u : 4u)) {
            f->fire = 0;
        } else if (fire != 3 || (LOOP_IS == 4 && !LOOP_POS)) { /* from the top: only once it has stopped */
            f->fire = 0;
            if (fire == 1) {
                f->rec = 1;
                f->rec_t = f->t;
                f->loop = 0;
            }
            ask(fire == 1 ? 1 : 2);
        }
    } else if (f->ending && (s32)(f->t - f->end_at) >= 0) {
        f->ending = f->rec = 0;
        if (st == 1) {
            f->loop = f->end_clocks;
            ask(2);
        }
    }
    __asm__ volatile("cpsie i");
    if (f->nudge && LOOP_POS == 48 && st == 2 && LOOP_IS == 2 && !LOOP_FADING) {
        LOOP_POS = (u32)(48 + f->nudge); /* at the seam, where the take was faded in */
        f->nudge = 0;
    }
    /* The echo. A new length: turn it down (8192 samples, its own smoothing takes it to nothing), empty the lines while
     * it is held at their first sample, let them run unheard for one new length, so that the first repeat does not
     * start with a step, then let it up again. The index is only ever brought back early: it cannot leave the lines. */
    u32 len = f->len, phase = f->phase;
    if (phase) {
        ECHO_LEVEL = 0;
        if (phase == 1 && ++f->at >= 8192) {
            f->phase = 2;
            f->at = 0;
        } else if (phase == 2) {
            ECHO_POS = 0;
            for (u32 k = 0; k < 32 && f->at < ECHO_MAX; k++, f->at++)
                ECHO_A[f->at] = ECHO_B[f->at] = 0;
            if (f->at >= ECHO_MAX) {
                f->len = len = f->next == ECHO_MAX ? 0 : f->next;
                f->phase = 3;
                f->at = 0;
            }
        } else if (phase == 3 && ++f->at >= f->next + 256) {
            f->phase = 0;
        }
    }
    if (len && ECHO_POS >= len)
        ECHO_POS = 0;
}

static int close(u32 a, u32 b)
{
    return a - b + (b >> 7) <= b >> 6; /* within 1 part in 128 */
}

/* Every 10 ms: a clock that stopped, the Recorder's light, the echo's length. */
__attribute__((noinline)) static void follow_panel(void)
{
    struct follow *f = &g->f;
    __asm__ volatile("cpsid i");
    u32 st = LOOP;
    if (PORTSC & 0x80) /* the cable is out */
        f->seen = f->last = f->t - LOST - 1;
    u32 alive = f->t - f->seen <= LOST;
    if (!alive) {
        f->run = f->arm = f->fire = f->rec = f->nudge = 0;
        if (f->ending) { /* the player asked for the end: make it now */
            f->ending = 0;
            if (st == 1) {
                f->loop = 0;
                ask(2);
                st = 2;
            }
        }
    }
    if (st != 1)
        f->rec = f->ending = 0;
    if (st == 0)
        f->loop = f->held = 0;
    if (st != 4)
        f->held = 0;
    if (st != (f->arm == 1 ? 0u : 4u))
        f->arm = 0;
    __asm__ volatile("cpsie i");

    u32 note = f->note, cur = f->len ? f->len : ECHO_MAX, want = cur;
    if (!note) {
        want = ECHO_MAX;
    } else if (alive && f->n - f->ref_n >= 2 * BEAT) {
        u32 clocks = note == 1 ? 24 : note == 2 ? 18 : note == 3 ? 12 : note == 4 ? 8 : 6;
        want = (u32)(f->spc * (float)clocks + 0.5f);
        while (want > ECHO_MAX)
            want >>= 1; /* too long for the line: half of it, still in time */
        if (want < 441)
            want = 441;
    }
    if (close(want, f->cand)) {
        f->age++;
    } else {
        f->cand = want;
        f->age = 0;
    }
    if (!f->phase && !close(f->cand, cur) && (f->age >= 50 || !note)) { /* steady for half a second */
        f->next = f->cand;
        f->at = 0;
        f->phase = 1;
    }

    if (f->arm || f->fire || f->ending) { /* blinking fast: red to record or to end, green to play */
        stock_light(0x19, 1, 0x14, 1, f->arm == 1 || f->fire == 1 || f->ending ? 0xFF0000 : 0x00FF00);
        f->lit = 1;
    } else if (f->lit || f->redraw) {
        f->lit = f->redraw = 0;
        stock_redraw(8);
    }
}

/* The chord channel. A key takes its own voice if it has one, else the free voice longest unused, else the voice
 * whose key has been down longest; that key's release then does nothing. */
static void chord_message(const u8 *p)
{
    u32 kind = p[1] >> 4, note = p[2], down = kind == 9 && p[3];
    if (kind == 11 && (note == 120 || note == 123)) {
        chord_off();
        return;
    }
    if (kind != 8 && kind != 9)
        return;
    struct voice *v = c->v, *take = v;
    u32 lowest = ~0u, held = 0;
    for (u32 i = 0; i < VOICES; i++) {
        u32 k = v[i].on && v[i].note == note ? 0 : v[i].age | v[i].on << 31;
        if (k < lowest) {
            lowest = k;
            take = &v[i];
        }
    }
    if (down) {
        float hz = notes[note % 12]; /* MIDI 48 to 59 */
        for (u32 o = note / 12; o < 4; o++)
            hz *= 0.5f;
        for (u32 o = note / 12; o > 4; o--)
            hz *= 2.0f;
        take->note = note;
        take->hz = hz;
        take->age = ++c->order;
        __asm__ volatile("" ::: "memory");
        take->on = 1;
    } else if (take->on && take->note == note) {
        take->age = ++c->order;
        take->on = 0;
    }
    for (u32 i = 0; i < VOICES; i++)
        held += v[i].on;
    c->held = held;
}

static float toward(float x, u32 up, float step)
{
    x += up ? step : -step;
    return x > 1.0f ? 1.0f : x < 0.0f ? 0.0f : x;
}

/* One sample of up to three voices from the stock shifter. All read the one delay line: each call writes the same
 * sample at the same place (the write index is put back), and each voice keeps its own read positions. The stock
 * harmony's call is still made, on its own state, so that it is where it would have been when the chord is let go, and
 * the two can be crossfaded. */
__attribute__((noinline)) static void chord_sample(float *in, float *out, float ratio)
{
    u32 write = SHIFT_W->w[0], held = c->held, fresh = c->mix <= 0;
    float one[2], sum = 0, power = 0, p = SUNG_HZ, sung = p * CORRECTION;
    stock_shift(in, out, ratio);
    u32 gap = g->f.t - c->seen;
    c->seen = g->f.t;
    if (!held && gap > 64) { /* let go while the harmony was not running (unison): nothing to fade from */
        c->mix = 0;
        for (u32 i = 0; i < VOICES; i++)
            c->v[i].gain = 0;
        return;
    }
    struct three kept_w = *SHIFT_W, kept_r = *SHIFT_R;
    for (u32 i = 0; i < VOICES; i++) {
        struct voice *v = &c->v[i];
        u32 on = v->on;
        if (v->gain <= 0) {
            if (!on)
                continue;
            v->w = kept_w;
            v->r = kept_r;
            v->ratio = v->folded = 0; /* none yet */
        }
        /* a key let go while others are down fades its voice; after the last one the whole chord fades instead */
        if (on)
            v->gain = fresh ? 1.0f : toward(v->gain, 1, 1.0f / 441);
        else if (held)
            v->gain = toward(v->gain, 0, 1.0f / 441);
        float r = v->ratio;
        if (p > 60.0f && sung > 30.0f && sung < 5000.0f) { /* else: no voice to measure, stay */
            float t = v->hz / sung; /* to the note itself ... */
            while (t > 2.5f)        /* ... by octaves into what the shifter does well */
                t *= 0.5f;
            while (t < 0.5f)
                t *= 2.0f;
            /* The same note at an edge (the voice, and so what it is corrected to, moved a semitone): stay in the
             * octave it is in. A new note is folded afresh. By the last target, not the ratio, which is still on its
             * way from the note before. */
            float was = v->hz == v->folded ? v->aim : 0;
            if (was > 1.84f * t && was < 2.16f * t && t < 1.3f)
                t *= 2.0f;
            else if (was > 0.46f * t && was < 0.54f * t && t > 0.96f)
                t *= 0.5f;
            v->folded = v->hz;
            v->aim = t;
            r = r > 0 ? r + 0.00113f * (t - r) : t; /* 20 ms */
            v->ratio = r;
        }
        v->w.w[0] = write;
        *SHIFT_W = v->w;
        *SHIFT_R = v->r;
        stock_shift(in, one, r > 0 ? r : ratio);
        v->w = *SHIFT_W;
        v->r = *SHIFT_R;
        sum += v->gain * one[0];
        power += v->gain * v->gain;
    }
    *SHIFT_W = kept_w;
    *SHIFT_R = kept_r;
    if (power > 1.0f) /* two or three voices as loud together as one */
        sum /= __builtin_sqrtf(power);
    float mix = toward(c->mix, held != 0, 1.0f / 441);
    c->mix = mix;
    out[0] += mix * (sum - out[0]);
    if (mix <= 0)
        for (u32 i = 0; i < VOICES; i++)
            c->v[i].gain = 0;
}

/* What the hook calls. The compiler places a function where it is first named, so this one stays next to the hooks:
 * kept to a jump, so that what follows them is still in the first two pieces. */
__attribute__((noinline)) static void chord(float *in, float *out, float ratio)
{
    chord_sample(in, out, ratio);
}

static void channel_message(const u8 *p)
{
    u32 kind = p[1] >> 4, a = p[2], b = p[3], n = g->count, j = 0;
    if ((p[1] & 15) == ((g->channel + 1) & 15)) {
        chord_message(p);
        return;
    }
    if ((p[1] & 15) != g->channel)
        return;
    if (kind == 8 || kind == 9) {
        u32 was = n ? g->held[n - 1] : 128; /* the note that was sounding */
        for (u32 i = 0; i < n; i++) /* take the note out if it is there */
            if (g->held[i] != a)
                g->held[j++] = g->held[i];
        if (kind == 9 && b) {
            if (j == 8) { /* drop the oldest */
                j = 7;
                for (u32 i = 0; i < 7; i++)
                    g->held[i] = g->held[i + 1];
            }
            g->held[j++] = (u8)a;
        }
        if (n && !j)
            g->age = 0;
        g->count = j;
        if (j) {
            retune();
            if (g->held[j - 1] != was)
                g->gen++; /* another note: its octave is chosen afresh */
        }
    } else if (kind == 14) {
        g->bend = (int)(a | b << 7) - 8192;
        if (n)
            retune();
    } else if (kind == 11 && (a == 120 || a == 123)) {
        silence();
    } else if (kind == 11 && a == 121) { /* reset controllers */
        g->bend = 0;
        if (n)
            retune();
    } else if (kind == 11) {
        control(a, b);
    }
}

/* USB interrupt: packets from the host. */
static int received(void *dev, struct ep_done *d, void *param)
{
    (void)param;
    if (d->len == ~0u) /* cancelled */
        return 0;
    for (u32 i = 0; i + 4 <= d->len; i += 4) {
        const u8 *p = g->rx + i;
        u32 cin = p[0] & 15;
        if (cin >= 8 && cin < 15)
            channel_message(p);
        if ((cin == 15 && p[1] >= 0xF8) || (cin == 3 && p[1] == 0xF2)) {
            __asm__ volatile("cpsid i"); /* the audio interrupt acts on the same state */
            transport(p[1], p[2] | p[3] << 7);
            __asm__ volatile("cpsie i");
        }
        if (cin < 4 || cin > 7 || g->ready)
            continue;
        u32 len = cin == 4 ? 3 : cin - 4;
        for (u32 k = 1; k <= len; k++) {
            if (p[k] == 0xF0)
                g->n = 0;
            else if (!g->n) /* the rest of a message whose start was not taken */
                continue;
            if (g->n == sizeof g->msg) { /* too long */
                g->n = 0;
                continue;
            }
            g->msg[g->n++] = p[k];
            if (p[k] == 0xF7) {
                if (g->n < 6 || U32(g->msg) != HEADER) { /* not for us */
                    g->n = 0;
                    continue;
                }
                __asm__ volatile("" ::: "memory");
                g->ready = 1;
                break;
            }
        }
    }
    return stock_recv(dev, 1, g->rx, packet());
}

static int sent(void *dev, struct ep_done *d, void *param)
{
    (void)dev;
    (void)d;
    (void)param;
    g->sending = 0;
    return 0;
}

static int usb_event(void *dev, u32 event, void *arg)
{
    if (event == 1 || event == 9) { /* bus reset; configuration chosen */
        u32 on = event == 9 && *(u8 *)arg == 1;
        if (event == 9 && g->open) {
            stock_ep_close(dev, 0x01);
            stock_ep_close(dev, 0x81);
        }
        silence();
        forget_controls();
        follow_off(); /* a new connection: the clock features are off until asked for again */
        g->bend = 0;
        g->open = on;
        g->n = 0;
        g->ready = 0;
        g->sending = 0;
        g->dev = dev;
        U8(0x2000D36E) = (u8)on; /* what the stock code reports as the configuration */
        if (!on)
            return 0;
        struct ep_init e;
        struct ep_cb c;
        e.size = (u16)packet();
        e.addr = 0x01;
        e.type = 2; /* bulk */
        e.zlt = 0;
        e.interval = 0;
        c.fn = (u32)received;
        c.param = 0;
        stock_ep_open(dev, &e, &c);
        e.addr = 0x81;
        e.zlt = 1; /* end a reply of whole packets with an empty one */
        c.fn = (u32)sent;
        stock_ep_open(dev, &e, &c);
        return stock_recv(dev, 1, g->rx, e.size);
    }
    if (event == 10) { /* interface setting: 0 is the only one; choosing it restarts the packet toggles */
        if (*(u8 *)arg)
            return 5;
        if (g->open && ((u8 *)arg)[1] == 1)
            ENDPTCTRL1 |= 0x00400040;
        return 0;
    }
    if (event == 11 || event == 12) {
        const u8 *from = event == 11 ? device : config;
        u32 len = event == 11 ? DEVICE_LEN : CONFIG_LEN;
        if (event == 12 && ((u8 *)arg)[8])
            return 5;
        for (u32 i = 0; i < len; i++)
            g->desc[i] = from[i];
        if (event == 12 && packet() == 512) {
            g->desc[OUT_SIZE] = g->desc[IN_SIZE] = 0;
            g->desc[OUT_SIZE + 1] = g->desc[IN_SIZE + 1] = 2;
        }
        ((u32 *)arg)[0] = (u32)g->desc;
        ((u32 *)arg)[1] = len;
        return 0;
    }
    return stock_usb_event(dev, event, arg); /* strings and the small queries */
}

static void put(u32 b)
{
    u8 *p = g->tx + g->tn;
    if (!g->tk) {
        p[0] = 4;
        p[2] = 0;
        p[3] = 0;
    }
    p[++g->tk] = (u8)b;
    if (b == 0xF7)
        p[0] = (u8)(4 + g->tk);
    if (g->tk == 3 || b == 0xF7) {
        g->tn += 4;
        g->tk = 0;
    }
}

static u32 number(const u8 *p)
{
    return p[0] | (u32)p[1] << 7 | (u32)p[2] << 14 | (u32)p[3] << 21 | (u32)p[4] << 28;
}

/* A page program with no erase, so the mode mark is never at risk when the channel changes. The stock write (N3)
 * always erases the sector first. Panel loop only, as all flash writes. */
static void program(u32 at, const u32 *data, u32 size)
{
    u32 status = 0;
    struct transfer t = {at, 0, 0, 3, 1, 0, 0}; /* sequence 3: write enable */
    if (stock_flexspi(FLEXSPI, &t))
        return;
    t.type = 3; /* write */
    t.seq = 5;  /* page program */
    t.data = data;
    t.size = size;
    if (stock_flexspi(FLEXSPI, &t))
        return;
    struct transfer s = {0, 0, 2, 2, 1, &status, 1}; /* read, sequence 2: status */
    while (!stock_flexspi(FLEXSPI, &s) && (status & 1))
        ;
    U32(FLEXSPI) |= 1; /* software reset, to empty the read buffers, as the stock write does */
    while (U32(FLEXSPI) & 1)
        ;
}

static void set_channel(u32 channel)
{
    if (channel == g->channel)
        return;
    __asm__ volatile("cpsid i");
    g->channel = channel;
    silence(); /* a held note's end would no longer be heard */
    g->bend = 0;
    __asm__ volatile("cpsie i");
    if (!g->ours)
        return; /* something else is in the sector: until power-off */
    if (g->next >= 1024) { /* full, after 1020 changes: the one time the mark is erased */
        stock_erase(FLAG_AT);
        program(FLAG_AT, g->flag, 8);
        g->next = RECORDS;
    }
    u32 w = record(channel);
    program(FLAG_AT + 4 * g->next++, &w, 4);
}

/* The monitor: one SysEx in g->msg, one reply. F0 7D 41 56 op ... F7 */
__attribute__((noinline)) static void command(void)
{
    const u8 *m = g->msg;
    u32 end = g->n - 1, op = m[4], a = number(m + 5), len = m[10] | (u32)m[11] << 7, sum = 0;
    u32 words = !((a | len) & 3), ok = 0;
    if (op == 0)
        ok = 1;
    if (op == 1)
        ok = end == 12 && len <= MAXDATA;
    if (op == 2)
        ok = len <= MAXDATA && end == 12 + 2 * len;
    if (op == 3)
        ok = end >= 10 && end <= 30 && end % 5 == 0;
    if (op == 5) /* the MIDI channel, 0-15: F0 7D 41 56 05 [channel] F7 */
        ok = end == 5 || (end == 6 && m[5] < 16);
    g->tn = 0;
    g->tk = 0;
    for (u32 i = 0; i < 4; i++)
        put(m[i]);
    put(ok ? op | 0x40 : 0x7F);
    if (!ok)
        put(op);
    else if (op == 5) {
        if (end == 6)
            set_channel(m[5]);
        put(g->channel);
    } else if (op == 0) {
        put(5); /* this patch */
        put(1); /* for stock V1.2.0 */
        put(2);
        put(0);
    } else if (op == 3) {
        u32 r[4] = {0, 0, 0, 0};
        for (u32 i = 10; i < end; i += 5)
            r[i / 5 - 2] = number(m + i);
        __asm__ volatile("dsb\n isb" ::: "memory");
        u32 v = ((u32(*)(u32, u32, u32, u32))(a | 1))(r[0], r[1], r[2], r[3]);
        for (u32 i = 0; i < 35; i += 7)
            put(v >> i & (i == 28 ? 15 : 127));
    } else {
        for (u32 i = 5; i < (op == 1 ? 12u : 10u); i++)
            put(m[i]);
        for (u32 i = 0; i < len; i += words ? 4 : 1) {
            u32 v = 0, size = words ? 4 : 1;
            if (op == 2) {
                for (u32 k = 0; k < size; k++)
                    v |= (u32)(m[12 + 2 * (i + k)] << 4 | m[13 + 2 * (i + k)]) << 8 * k;
                if (words)
                    U32(a + i) = v;
                else
                    U8(a + i) = (u8)v;
            }
            v = words ? U32(a + i) : U8(a + i);
            for (u32 k = 0; k < size; k++, v >>= 8) {
                sum += v & 255;
                if (op == 1) {
                    put(v >> 4 & 15);
                    put(v & 15);
                }
            }
        }
        if (op == 2)
            put(sum & 127);
    }
    put(0xF7);
    g->sending = 1;
    if (stock_send(g->dev, 1, g->tx, g->tn))
        g->sending = 0;
}

/* The rest of J1. The mode is kept in flash; exactly D and A held changes it over. The new mode is saved later
 * (hook_panel) and only over a blank sector or our own: anything else there stays, and the change then lasts until
 * power-off. That includes our own sector if power fails during its erase: the host can erase it then. The MIDI channel
 * is the last record; one cut short, unreadable or in a sector that is not ours means channel 8. */
__attribute__((noinline)) static void mode_start(void)
{
    u32 ours = (FLAG[0] & MAGIC) == MAGIC; /* blank, or our mark, whole or cut short while being written */
    u32 last = ~0u, next = RECORDS;
    ours &= FLAG[2] == ~0u && FLAG[3] == ~0u;
    for (u32 i = RECORDS; i < 1024; i++) {
        u32 w = FLAG[i];
        if (w != ~0u) {
            ours &= (w & RECORD) == RECORD; /* a record, whole or cut short: bits are only ever left at 1 */
            last = w;
            next = i + 1;
        }
    }
    g->ours = ours;
    g->next = next;
    g->flag[0] = FLAG[0]; /* what the first two words should hold, should the sector ever be erased for room */
    g->flag[1] = FLAG[1];
    g->channel = ours && last == record(last >> 16 & 15) ? last >> 16 & 15 : CHANNEL - 1;
    u32 same = 0, midi = FLAG[0] == MAGIC && FLAG[1] == 1;
    for (int i = 0; i < 6; i++) {
        u32 raw = 0; /* pressed = 0 */
        stock_spi_read(0x15CD0, 0, &raw, 4);
        same = (~raw & KEYS) == D_AND_A ? same + 1 : 0;
        stock_delay_us(2000, 600000000);
    }
    if (same >= 4) {
        midi ^= 1;
        g->flag[0] = MAGIC;
        g->flag[1] = midi;
        g->save = g->ours;
    }
    if (midi) {
        g->midi = 1;
        U32(0x20001304) = (u32)usb_event;
        U8(0x20001308) = 0; /* no audio classes */
    }
}

static void event(u32 number)
{
    u8 e = (u8)number;
    if (looper_press(number))
        return;
    stock_event(&e);
}

static void value(u32 control, u32 v)
{
    u32 w = 0x02000000 | control << 16 | v;
    stock_value(&w);
}

/* One CC as panel actions. A switch or pad already where asked is left alone. */
static void apply(u32 cc, u32 v)
{
    if (cc < 24) { /* Auto-Tune, Harmony, Echo, Reverb knobs */
        u32 code = cc == 20 ? 0 : cc == 21 ? 2 : cc == 22 ? 1 : 3;
        value(code, (v * 4095 + 63) / 127);
    } else if (cc < 26) { /* PITCH, EFFECTS pads */
        u32 n = cc - 24, on = v >= 64;
        if (U8(0x200013EC + n)) { /* momentary: held or let go */
            value(4 + n, on ? 0xFFF : 0);
        } else if (U8(0x200013EE + n) != on) { /* latching: a press toggles */
            value(4 + n, 0);
            value(4 + n, 0xFFF);
            value(4 + n, 0);
        }
    } else if (cc == 26) {
        event(v); /* key buttons C to B are events 0 to 6 */
    } else if (cc == 27) { /* 0 major, 1 KeyLearn, 2 minor, as P[4] holds it */
        u32 now = KEYSW;
        if (v != now)
            event(v == 0 ? 0x0D : v == 2 ? 0x0C : now == 0 ? 0x16 : 0x17);
    } else if (cc == 28) {
        if (v != SCALE)
            event(v ? 0x09 : 0x14);
    } else if (cc == 29) { /* Anti-Feedback: one event a level up, round */
        for (u32 n = (v - P[6]) & 3; n; n--)
            event(0x07);
    } else if (cc == 31) { /* doubling: 0 +3rd, 1 unison, 2 -3rd */
        u32 now = P[1];
        if (v != now)
            event(v == 0 ? 0x0E : v == 2 ? 0x0F : now == 0 ? 0x18 : 0x19);
    } else if (cc == 102) { /* Vocal Erase */
        if ((v != 0) != P[2])
            event(v ? 0x15 : 0x0A);
    } else if (cc == 103) { /* 0 sharp, 1 natural, 2 flat */
        u32 now = P[5];
        if (v != now)
            event(v == 0 ? 0x10 : v == 2 ? 0x11 : now == 0 ? 0x1A : 0x1B);
    }
}

/* Every 10 ms: the latest value of each control, and one looper press, so that each is seen. */
__attribute__((noinline)) static void apply_controls(void)
{
    for (u32 i = 0; i < SLOTS; i++) {
        __asm__ volatile("cpsid i");
        u32 v = g->pend[i];
        g->pend[i] = 0;
        __asm__ volatile("cpsie i");
        if (v)
            apply(ccs[2 * i], v - 1);
    }
    u32 press = 0;
    __asm__ volatile("cpsid i");
    if (g->head != g->tail)
        press = g->queue[g->tail++ & 15];
    __asm__ volatile("cpsie i");
    if (press)
        event(press == 1 ? 0x08 : press == 2 ? 0x1F : 0x1E); /* press, stop, clear */
}
