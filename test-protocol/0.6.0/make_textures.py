"""Writes generated textures for the preview tests, and renames the textures a copied model names, so no
game file is part of a fixture.

    python make_textures.py C:\\temp\\aet-test-PRV-filter\\Data\\Art\\Textures\\EB_Basewall.tga
    python make_textures.py tga <path> [size]
    python make_textures.py png <path> [size]
    python make_textures.py dds <path> [size]
    python make_textures.py ddsmips <path> [size]
    python make_textures.py broken <path>
    python make_textures.py cut <path>
    python make_textures.py megatexture <textures folder>
    python make_textures.py rename <model> OLD=NEW [OLD=NEW ...]

A bare path writes the TGA PRV-56 (#418) filters and mipmaps. The TGA is uncompressed 32-bit true colour
(image type 2, descriptor 8: eight alpha bits, rows bottom-up), pixels BGRA. The PNG is 8-bit RGBA (colour
type 6), one filter-0 scanline after another, deflated. The DDS is uncompressed 32-bit A8R8G8B8 with no mip
chain. Each format draws its own colours, so a screenshot tells them apart. `broken` writes a DDS cut off
inside its header, which no decoder reads - for PRV-93 (#498). `cut` writes a 64x64 DXT5 DDS of seven mips
whose header is whole and whose texels end early: no decoder reads it, and its header still says what it is.
`ddsmips` writes the same DDS format as `dds` with its whole mip chain down to 1x1, every level one solid
colour of MIP_COLOURS, so a pixel says which level is drawn - for PRV-93's texture viewer (#498).

`megatexture` writes a project's own command bar mega texture into a textures folder: Mt_commandbar.tga, a
64x64 atlas in the game's layout (32-bit BGRA, image type 2, descriptor 0, rows bottom-up), transparent but
for one 32x32 icon at x 16, y 8 counted from the top, and Mt_commandbar.mtd indexing that icon as
I_BUTTON_PRV94_WING.TGA - a count, then one 81-byte record of the name, x, y, width, height and an alpha
byte. The icon is in no file of its own, as a unit's button in the game is not - for PRV-94 (#498).

`rename` rewrites texture names inside a model in place - for PRV-59 (#420), whose models are copies of a
game model naming textures the test needs under other names and formats. A name is stored with its length,
so OLD and NEW must be the same length; a name the model does not carry is an error, not a silent no-op."""
import os
import struct
import sys
import zlib

CELL = 16

# One colour a mip level, level 0 first: as many as a 64x64 chain has levels.
MIP_COLOURS = [
    (200, 40, 40, 255),
    (40, 180, 60, 255),
    (40, 80, 200, 255),
    (220, 200, 40, 255),
    (180, 60, 200, 255),
    (40, 200, 200, 255),
    (240, 240, 240, 255),
]


def checker(size, light, dark):
    """Rows top-down, each pixel (r, g, b, a)."""
    return [
        [light if ((x // CELL) + (y // CELL)) % 2 == 0 else dark for x in range(size)]
        for y in range(size)
    ]


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)


def tga(size):
    rows = checker(size, (230, 230, 230, 255), (200, 90, 40, 255))
    header = struct.pack("<BBBHHBHHHHBB", 0, 0, 2, 0, 0, 0, 0, 0, size, size, 32, 8)
    pixels = bytearray()
    # Written in the order PRV-56's first version wrote them, so its texture stays byte for byte the same.
    for row in rows:
        for r, g, b, a in row:
            pixels += bytes((b, g, r, a))
    return header + bytes(pixels)


def png(size):
    rows = checker(size, (240, 200, 40, 255), (40, 160, 70, 255))

    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    raw = bytearray()
    for row in rows:
        raw.append(0)
        for pixel in row:
            raw += bytes(pixel)
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
            + chunk(b"IEND", b""))


def dds(size):
    rows = checker(size, (220, 220, 250, 255), (90, 40, 160, 255))
    return dds_of(size, [rows])


def ddsmips(size):
    levels = []
    edge = size
    while edge >= 1:
        colour = MIP_COLOURS[len(levels) % len(MIP_COLOURS)]
        levels.append([[colour] * edge for _ in range(edge)])
        edge //= 2
    return dds_of(size, levels)


def dds_of(size, levels):
    """An A8R8G8B8 DDS of the given levels, each rows top-down; more than one level is a mip chain."""
    # DDSD_CAPS | DDSD_HEIGHT | DDSD_WIDTH | DDSD_PITCH | DDSD_PIXELFORMAT
    flags = 0x1 | 0x2 | 0x4 | 0x8 | 0x1000
    # DDSCAPS_TEXTURE, and for a chain DDSCAPS_COMPLEX | DDSCAPS_MIPMAP with DDSD_MIPMAPCOUNT.
    caps = 0x1000
    mips = 0
    if len(levels) > 1:
        flags |= 0x20000
        caps |= 0x8 | 0x400000
        mips = len(levels)
    # DDPF_ALPHAPIXELS | DDPF_RGB, 32 bits, masks for A8R8G8B8.
    pixel_format = struct.pack("<IIIIIIII", 32, 0x41, 0, 32, 0x00FF0000, 0x0000FF00, 0x000000FF, 0xFF000000)
    header = (struct.pack("<IIIIIII", 124, flags, size, size, size * 4, 0, mips) + b"\0" * 44 + pixel_format
              + struct.pack("<IIIII", caps, 0, 0, 0, 0))
    pixels = bytearray()
    for rows in levels:
        for row in rows:
            for r, g, b, a in row:
                pixels += bytes((b, g, r, a))
    return b"DDS " + header + bytes(pixels)


def rename(model, pairs):
    with open(model, "rb") as f:
        data = f.read()
    for pair in pairs:
        old, new = pair.split("=", 1)
        if len(old) != len(new):
            sys.exit(f"rename: '{old}' and '{new}' differ in length")
        count = data.count(old.encode("ascii"))
        if count == 0:
            sys.exit(f"rename: {model} names no '{old}'")
        data = data.replace(old.encode("ascii"), new.encode("ascii"))
        print(f"renamed {old} -> {new} in {model} ({count}x)")
    with open(model, "wb") as f:
        f.write(data)


def broken():
    """The DDS magic and the first few bytes of a header that never ends."""
    return b"DDS " + struct.pack("<II", 124, 0x1007) + b"\0" * 12


def cut():
    """A whole header of a 64x64 DXT5 DDS with its mip chain, and 100 bytes of the 5488 its texels take."""
    # DDSD_CAPS | DDSD_HEIGHT | DDSD_WIDTH | DDSD_PIXELFORMAT | DDSD_MIPMAPCOUNT | DDSD_LINEARSIZE
    flags = 0x1 | 0x2 | 0x4 | 0x1000 | 0x20000 | 0x80000
    # DDPF_FOURCC
    pixel_format = struct.pack("<II4sIIIII", 32, 0x4, b"DXT5", 0, 0, 0, 0, 0)
    # DDSCAPS_TEXTURE | DDSCAPS_COMPLEX | DDSCAPS_MIPMAP
    return (b"DDS " + struct.pack("<IIIIIII", 124, flags, 64, 64, 4096, 0, 7) + b"\0" * 44 + pixel_format
            + struct.pack("<IIIII", 0x1000 | 0x8 | 0x400000, 0, 0, 0, 0) + b"\0" * 100)


MEGA_SIZE = 64
ICON_NAME = "I_BUTTON_PRV94_WING.TGA"
ICON_AREA = (16, 8, 32, 32)
ICON_COLOUR = (200, 120, 30, 255)


def megatexture(folder):
    x0, y0, width, height = ICON_AREA
    pixels = bytearray()
    # Rows bottom-up: the file's first row is the picture's last.
    for row in reversed(range(MEGA_SIZE)):
        for x in range(MEGA_SIZE):
            inside = x0 <= x < x0 + width and y0 <= row < y0 + height
            r, g, b, a = ICON_COLOUR if inside else (0, 0, 0, 0)
            pixels += bytes((b, g, r, a))
    header = struct.pack("<BBBHHBHHHHBB", 0, 0, 2, 0, 0, 0, 0, 0, MEGA_SIZE, MEGA_SIZE, 32, 0)
    write(os.path.join(folder, "Mt_commandbar.tga"), header + bytes(pixels))
    record = ICON_NAME.encode("ascii").ljust(64, b"\0") + struct.pack("<IIIIB", x0, y0, width, height, 1)
    write(os.path.join(folder, "Mt_commandbar.mtd"), struct.pack("<I", 1) + record)


WRITERS = {"tga": tga, "png": png, "dds": dds, "ddsmips": ddsmips}

if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "rename":
        rename(args[1], args[2:])
    elif args and args[0] == "broken":
        write(args[1], broken())
        print(f"wrote {args[1]} (a DDS cut off in its header)")
    elif args and args[0] == "cut":
        write(args[1], cut())
        print(f"wrote {args[1]} (a DXT5 DDS cut off in its texels)")
    elif args and args[0] == "megatexture":
        megatexture(args[1])
        print(f"wrote Mt_commandbar.tga and .mtd in {args[1]} ({ICON_NAME} only in the mega texture)")
    elif args and args[0] in WRITERS:
        size = int(args[2]) if len(args) > 2 else 128
        write(args[1], WRITERS[args[0]](size))
        print(f"wrote {args[1]} ({size}x{size} {args[0].upper()})")
    else:
        write(args[0], tga(256))
        print(f"wrote {args[0]} (256x256 TGA)")
