import sys
import zlib
from struct import unpack
def load_png(fn):
    data = open(fn,'rb').read()
    w, h = unpack('>II', data[16:24])
    ch = {0:1, 2:3, 6:4}[data[25]]
    pos = 8; idat = b''
    while pos < len(data):
        ln = unpack('>I', data[pos:pos+4])[0]; typ = data[pos+4:pos+8].decode()
        if typ == 'IDAT': idat += data[pos+8:pos+8+ln]
        pos += 12 + ln
    raw = zlib.decompress(idat)
    stride = w*ch
    def paeth(a,b,c):
        p = a+b-c; pa=abs(p-a); pb=abs(p-b); pc=abs(p-c)
        if pa<=pb and pa<=pc: return a
        if pb<=pc: return b
        return c
    prev = bytearray(stride)
    px = []
    for y in range(h):
        off = y*stride
        ft = raw[off]
        cur = bytearray(raw[off+1:off+1+stride])
        if ft == 1:
            for i in range(ch, stride): cur[i] = (cur[i]+cur[i-ch])&255
        elif ft == 2:
            for i in range(stride): cur[i] = (cur[i]+prev[i])&255
        elif ft == 3:
            for i in range(stride):
                a = cur[i-ch] if i>=ch else 0
                cur[i] = (cur[i]+((a+prev[i])>>1))&255
        elif ft == 4:
            for i in range(stride):
                a = cur[i-ch] if i>=ch else 0
                c = prev[i-ch] if i>=ch else 0
                cur[i] = (cur[i]+paeth(a,prev[i],c))&255
        px.append(cur)
        prev = cur
    return w, h, ch, px
def lum(px, ch, x, y):
    i = x*ch
    return (px[y][i]*299 + px[y][i+1]*587 + px[y][i+2]*114) // 1000
if __name__ == '__main__':
    import zlib
    fn = sys.argv[1]
    w, h, ch, px = load_png(fn)
    print(fn, w, h)
    # for each column, find the topmost pixel that is "dark" (animal) vs sky:
    # sky is bright & bluish in top half. Animal = significantly darker than surroundings.
    # Simpler: per-column luminance profile compressed to 32 buckets
    W = 96
    prof = []
    for bx in range(W):
        x0, x1 = bx*w//W, (bx+1)*w//W
        # sample rows 300..560 (middle band where animals stand)
        vals = []
        for x in range(x0, x1, 3):
            col_lums = [lum(px, ch, x, y) for y in range(300, 560, 6)]
            vals.append(min(col_lums))
        prof.append(int(sum(vals)/len(vals)))
    chars = ' .:-=+*#%@'
    mx = max(prof) or 1
    row = ''
    for v in prof:
        # low value = dark = animal -> use high char
        row += chars[min(9, 9 - v*9//(mx//10 or 1))]
    print('darkness profile (row 300-560):')
    print(row)
