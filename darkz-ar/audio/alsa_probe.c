#include <alsa/asoundlib.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int run_tone(void) {
    snd_pcm_t *pcm = NULL;
    int err = snd_pcm_open(&pcm, "default", SND_PCM_STREAM_PLAYBACK, 0);
    if (err < 0) { fprintf(stderr, "ALSA open: %s\n", snd_strerror(err)); return 2; }
    err = snd_pcm_set_params(pcm, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED,
                             2, 48000, 1, 120000);
    if (err < 0) {
        fprintf(stderr, "ALSA configure 48kHz stereo S16_LE: %s\n", snd_strerror(err));
        snd_pcm_close(pcm);
        return 3;
    }
    int16_t samples[480 * 2];
    const double pi = 3.14159265358979323846;
    for (int i = 0; i < 480; ++i) {
        int16_t v = (int16_t)(5000.0 * sin(2.0 * pi * 440.0 * i / 48000.0));
        samples[i * 2] = v;
        samples[i * 2 + 1] = v;
    }
    for (int n = 0; n < 25; ++n) {
        snd_pcm_sframes_t written = snd_pcm_writei(pcm, samples, 480);
        if (written < 0) {
            written = snd_pcm_recover(pcm, (int)written, 1);
            if (written < 0) { fprintf(stderr, "ALSA write: %s\n", snd_strerror((int)written)); break; }
        }
    }
    snd_pcm_drain(pcm);
    snd_pcm_close(pcm);
    return 0;
}

int main(int argc, char **argv) {
    int tone = 0;
    if (argc == 2 && strcmp(argv[1], "--tone") == 0) tone = 1;
    else if (argc == 2 && strcmp(argv[1], "--help") == 0) {
        puts("Usage: darkz-ar-alsa-probe [--tone]");
        puts("Default is read-only capability check; --tone plays a short, quiet 440 Hz test.");
        return 0;
    } else if (argc != 1) return 2;

    snd_pcm_t *pcm = NULL;
    int err = snd_pcm_open(&pcm, "default", SND_PCM_STREAM_PLAYBACK, SND_PCM_NONBLOCK);
    if (err < 0) {
        fprintf(stderr, "ALSA default playback unavailable: %s\n", snd_strerror(err));
        return 1;
    }
    snd_pcm_hw_params_t *params;
    snd_pcm_hw_params_alloca(&params);
    err = snd_pcm_hw_params_any(pcm, params);
    if (err < 0) {
        fprintf(stderr, "ALSA hardware query: %s\n", snd_strerror(err));
        snd_pcm_close(pcm);
        return 1;
    }
    int s16 = snd_pcm_hw_params_test_format(pcm, params, SND_PCM_FORMAT_S16_LE);
    int stereo = snd_pcm_hw_params_test_channels(pcm, params, 2);
    unsigned int rate = 48000;
    int rate_result = snd_pcm_hw_params_test_rate(pcm, params, rate, 0);
    printf("ALSA default playback: available\n");
    printf("S16_LE: %s\n", s16 == 0 ? "yes" : "no");
    printf("stereo: %s\n", stereo == 0 ? "yes" : "no");
    printf("48000 Hz: %s\n", rate_result == 0 ? "yes" : "no");
    snd_pcm_close(pcm);
    return tone ? run_tone() : 0;
}
