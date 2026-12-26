#!/usr/bin/env python3
"""Draws a video in this terminal with Kitty graphics, following audio.jxa's clock.

  video.py --ffmpeg F --file V --audio A --dir D --size WxH --fps N

audio.jxa plays the sound and owns the time (state.json in D). This only decodes
frames with ffmpeg and shows the one that is due. It ends when D is gone.
Keys: space play/pause, left/right 5 s, q close.
"""
import argparse, base64, fcntl, json, os, queue, re, select, shutil, signal, struct, subprocess, sys, termios, threading, time, tty, zlib

MAX_SIDE = 720  # longest side of the frames sent; the terminal scales them up
HERE = os.path.dirname(os.path.abspath(__file__))


class Decoder:
    """ffmpeg from `start`, a few frames ahead. Frames are (time, rgb)."""

    def __init__(self, a, start, size):
        self.start, self.fps, self.frames, self.done = start, a.fps, queue.Queue(8), False
        w, h = size
        self.proc = subprocess.Popen(
            [a.ffmpeg, "-v", "error", "-nostdin", "-ss", "%.3f" % start, "-i", a.file, "-an", "-sn",
             "-vf", "fps=%g,scale=%d:%d" % (a.fps, w, h), "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.stop = threading.Event()
        threading.Thread(target=self.read, args=(w * h * 3,), daemon=True).start()

    def read(self, n):
        i = 0
        while not self.stop.is_set():
            data = self.proc.stdout.read(n)
            if len(data) < n:
                break
            item = (self.start + i / self.fps, data)
            i += 1
            while not self.stop.is_set():
                try:
                    self.frames.put(item, timeout=0.2)
                    break
                except queue.Full:
                    pass
        self.done = True

    def close(self):
        self.stop.set()
        self.proc.kill()
        self.proc.wait()


class Screen:
    """Two image ids in turn: the next frame is sent whole, placed, then the old one is freed."""

    def __init__(self, size):
        self.video, self.id = size, 1
        self.measure()

    @staticmethod
    def now():
        rows, cols = struct.unpack("HHHH", fcntl.ioctl(1, termios.TIOCGWINSZ, b"\0" * 8))[:2]
        return rows or 24, cols or 80

    def measure(self):
        self.cells = rows, cols = self.now()
        os.write(1, b"\x1b[16t")  # Herdr reports no pixel size through the ioctl, but answers this
        reply = os.read(0, 256) if select.select([0], [], [], 0.5)[0] else b""
        m = re.search(rb"\x1b\[6;(\d+);(\d+)t", reply)
        cw, ch = (int(m[2]), int(m[1])) if m else (1, 2)
        vw, vh = self.video
        k = min(cols * cw / vw, rows * ch / vh)
        self.c, self.r = max(1, min(cols, round(vw * k / cw))), max(1, min(rows, round(vh * k / ch)))
        self.x, self.y = (cols - self.c) // 2 + 1, (rows - self.r) // 2 + 1
        os.write(1, b"\x1b_Ga=d,d=A,q=2\x1b\\\x1b[2J\x1b[?25l")

    def show(self, rgb, size):
        old, self.id = self.id, 3 - self.id
        data = base64.b64encode(zlib.compress(rgb, 1))
        out, head = [], b"a=t,f=24,o=z,s=%d,v=%d,i=%d,q=2," % (size[0], size[1], self.id)
        for i in range(0, len(data), 4096):
            out.append(b"\x1b_G%sm=%d;%s\x1b\\" % (head, i + 4096 < len(data), data[i:i + 4096]))
            head = b""
        out.append(b"\x1b[%d;%dH\x1b_Ga=p,i=%d,p=1,C=1,q=2,c=%d,r=%d\x1b\\" % (self.y, self.x, self.id, self.c, self.r))
        out.append(b"\x1b_Ga=d,d=I,i=%d,q=2\x1b\\" % old)
        sys.stdout.buffer.write(b"".join(out))
        sys.stdout.buffer.flush()


def main():
    ap = argparse.ArgumentParser()
    for name in ("ffmpeg", "file", "audio", "dir", "size"):
        ap.add_argument("--" + name, required=True)
    ap.add_argument("--fps", type=float, default=30)
    a = ap.parse_args()
    a.fps = min(30.0, a.fps if a.fps > 0 else 30.0)
    vw, vh = (int(n) for n in a.size.split("x"))
    k = min(1.0, MAX_SIDE / max(vw, vh))
    size = max(2, round(vw * k / 2) * 2), max(2, round(vh * k / 2) * 2)
    statef, cmdf = os.path.join(a.dir, "state.json"), os.path.join(a.dir, "cmd.json")

    def send(**cmd):
        tmp = "%s.%d" % (cmdf, os.getpid())
        with open(tmp, "w") as f:
            json.dump(dict(cmd, seq="v%d" % time.time_ns()), f)
        os.replace(tmp, cmdf)

    keep = termios.tcgetattr(0)
    tty.setcbreak(0)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    signal.signal(signal.SIGHUP, lambda *_: sys.exit(0))
    audio = subprocess.Popen(["osascript", "-l", "JavaScript", os.path.join(HERE, "audio.jxa"), a.audio, a.dir],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    screen, dec, state, last, held = Screen((vw, vh)), None, None, None, None
    try:
        while os.path.isdir(a.dir) and audio.poll() is None:
            try:
                with open(statef) as f:
                    state = json.load(f)
            except (OSError, ValueError):
                pass
            if state is None or state.get("error"):
                time.sleep(0.05)
                continue
            now = state["t"] + (max(0.0, time.time() - state["at"] / 1000) if state["playing"] else 0.0)
            now = min(now, state["dur"])
            if dec is None or now < dec.start - 0.05 or (last is not None and (now < last - 0.3 or now > last + 2)):
                if dec:
                    dec.close()
                dec, last, held = Decoder(a, now, size), None, None
            if screen.now() != screen.cells:  # the window opens, and is sized, after this starts
                screen.measure()
                if last is not None and not state["playing"]:
                    dec.close()
                    dec, last, held = Decoder(a, now, size), None, None
            # The newest frame that is due; the first one after a seek shows at once.
            due = None
            while True:
                if held is None:
                    try:
                        held = dec.frames.get(timeout=0.05 if last is None and due is None and not dec.done else 0)
                    except queue.Empty:
                        break
                if held[0] <= now or (last is None and due is None):
                    due, held = held, None
                else:
                    break
            if due:
                screen.show(due[1], size)
                last = due[0]
            wait = 0.05 if not state["playing"] else max(0.002, min(0.03, (held[0] - now) if held else 0.01))
            if select.select([0], [], [], wait)[0]:
                key = os.read(0, 64)
                if key == b" ":
                    send(op="pause" if state["playing"] else "play")
                elif key in (b"\x1b[C", b"\x1bOC", b"\x1b[D", b"\x1bOD"):
                    send(op="seek", t=max(0, min(state["dur"], now + (5 if key[-1:] == b"C" else -5))))
                elif key == b"q":
                    break
    finally:
        if dec:
            dec.close()
        audio.terminate()
        shutil.rmtree(a.dir, ignore_errors=True)
        termios.tcsetattr(0, termios.TCSANOW, keep)


if __name__ == "__main__":
    main()
