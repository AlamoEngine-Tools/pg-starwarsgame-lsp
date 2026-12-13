// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;
using PG.StarWarsGame.LSP.Core.Persistence;

namespace PG.StarWarsGame.LSP.Server.Persistence;

/// <summary>
///     The data objects the panels keep between sessions, each a typed object of its own (#505).
///     <para>
///         Eclipse Scout's pairing: each class here has a TypeScript counterpart in the client's
///         <c>src/protocol/dataObjects.ts</c> under the same <c>_type</c>, and
///         <c>DataObjectMappingTest</c> holds the two lists to each other. The server owns what makes
///         an object durable - its version, its steps and its shape pin; the client builds and reads
///         it.
///     </para>
///     <para>
///         Each is stored at the UI path of the element it belongs to, inside a view state document
///         (project tier, shared or personal) or the user state document. A change to one object's
///         shape bumps that object's version and fails its own pin, and no document's.
///     </para>
/// </summary>
public static class ViewDataObjects
{
    private static readonly TypeVersion V1 = TypeVersion.Of("aetswg", 1);

    /// <summary>Every data object, by type name, with the version this build writes and its class.</summary>
    public static readonly IReadOnlyList<TypeRegistration> All =
    [
        new("aetswg.DialogPlacement", V1, typeof(DialogPlacement)),
        new("aetswg.DockSize", V1, typeof(DockSize)),
        new("aetswg.PreviewRoom", V1, typeof(PreviewRoom)),
        new("aetswg.WeaponBench", V1, typeof(WeaponBench)),
        new("aetswg.PreviewFaction", V1, typeof(PreviewFaction)),
        new("aetswg.EncyclopediaScreen", V1, typeof(EncyclopediaScreen)),
        new("aetswg.TileLayout", V1, typeof(TileLayout)),
        new("aetswg.CanvasView", V1, typeof(CanvasView)),
        new("aetswg.SimulationView", V1, typeof(SimulationView))
    ];

    /// <summary>Each object's shape at its version. See <see cref="DocumentSignature" />.</summary>
    public static readonly IReadOnlyList<DocumentShapePin> Shapes =
    [
        new("aetswg.DialogPlacement", V1, "e4967211484722ca93029657b97e4157acf4ad00d58af1c831c0cac281ffd00d"),
        new("aetswg.DockSize", V1, "46d97e597c074b5a2a06a4b375b95f6dcf102023189837dcc257fff8be5e1457"),
        new("aetswg.PreviewRoom", V1, "146cfeea69d6580cb683347eaad3e8a02396e3c6576af83bef14ec47c0d657a8"),
        new("aetswg.WeaponBench", V1, "5c5dbe44483120cc7d89e51d862e0d274257f6f6747c11d378ebdf4320c78652"),
        new("aetswg.PreviewFaction", V1, "8fbbf9aec914bc46a5d2dc4aebf2aabe39530a6510a4a84d6b358b5e6ad70752"),
        new("aetswg.EncyclopediaScreen", V1, "fac40621fa189945e641df7265f1e62cda122c542cfd53cc3565ee6ecc4f1dec"),
        new("aetswg.TileLayout", V1, "e7724c6fb019292e09546575ded20edf0ea1c6ad6711d5c7658d787e1e170c42"),
        new("aetswg.CanvasView", V1, "73f04c5eb612333f0db7f26f585e32ffa29eb6728f84f9e96c2bc7b394bf57cd"),
        new("aetswg.SimulationView", V1, "6f85e14cff5a21645fd05fbcc318ddac3668e954cf5003ab8834a3dec2ce0eee")
    ];
}

/// <summary>What a graph canvas draws behind its nodes that is the reader's choice: the dotted grid.</summary>
[PublicAPI]
public sealed record CanvasView
{
    /// <summary>The dotted grid, shown unless turned off.</summary>
    public bool Grid { get; init; } = true;
}

/// <summary>How the story simulator plays a story forward, and what its canvas leaves out while it runs.</summary>
[PublicAPI]
public sealed record SimulationView
{
    /// <summary><c>step</c>, one tick per press, or <c>custom</c>, at <see cref="TicksPerSecond" />.</summary>
    public string Pace { get; init; } = "custom";

    public double TicksPerSecond { get; init; } = 1;

    /// <summary>Whether an answer sets the story going again.</summary>
    public bool AutoResume { get; init; } = true;

    /// <summary>The path taken stands out, and the rest recedes.</summary>
    public bool ActiveOnly { get; init; } = true;

    /// <summary>The flow tints are off the edges.</summary>
    public bool HideFlow { get; init; }

    /// <summary>The script states are off the canvas.</summary>
    public bool HideLua { get; init; }
}

/// <summary>Where a dialog was last placed: its corner as a share of the room around it, and its size.</summary>
[PublicAPI]
public sealed record DialogPlacement
{
    public double XRatio { get; init; }
    public double YRatio { get; init; }
    public double Width { get; init; }
    public double Height { get; init; }
}

/// <summary>
///     A preview page's tiles (#347): its column count, and each tile of the page's catalogue by its
///     id, with its place, its size and whether it is shown. A page's default and a person's saved
///     layout are this one object.
/// </summary>
[PublicAPI]
public sealed record TileLayout
{
    /// <summary>The columns of the grid; rows are as many as the tiles take.</summary>
    public int Columns { get; init; } = 3;

    /// <summary>Every tile, in reading order.</summary>
    public List<LayoutTile> Tiles { get; init; } = [];

    /// <summary>The rows the shown tiles and spacers take. A method, so it is not part of the object's shape.</summary>
    public int RowsTaken()
    {
        return Tiles.Where(t => t.Shown).Select(t => t.Y + t.Height).DefaultIfEmpty(0).Max();
    }
}

/// <summary>One tile of a <see cref="TileLayout" />, placed and sized in grid cells.</summary>
[PublicAPI]
public sealed record LayoutTile
{
    /// <summary>The prefix of a spacer's id: a layout holds any number, each an entry of its own.</summary>
    public const string SpacerPrefix = "spacer:";

    /// <summary>The tile's id in its page's catalogue, or a spacer's.</summary>
    public string Id { get; init; } = string.Empty;

    public int X { get; init; }
    public int Y { get; init; }
    public int Width { get; init; } = 1;
    public int Height { get; init; } = 1;

    /// <summary>Whether the tile is shown; a spacer always is.</summary>
    public bool Shown { get; init; } = true;

    /// <summary>Whether this is a spacer, which only takes cells. A method, so it is not part of the object's shape.</summary>
    public bool IsSpacer()
    {
        return Id.StartsWith(SpacerPrefix, StringComparison.Ordinal);
    }
}

/// <summary>How wide a dock is.</summary>
[PublicAPI]
public sealed record DockSize
{
    public double Width { get; init; }
}

/// <summary>The screen the encyclopedia card is drawn for.</summary>
[PublicAPI]
public sealed record EncyclopediaScreen
{
    public int Width { get; init; }
    public int Height { get; init; }
}

/// <summary>The faction a preview tints with, by name, or a colour chosen by hand as <c>#rrggbb</c>.</summary>
[PublicAPI]
public sealed record PreviewFaction
{
    public string? Faction { get; init; }
    public string? CustomColour { get; init; }
}

/// <summary>The weapon built in the preview's attacker panel, and the ones saved by name.</summary>
[PublicAPI]
public sealed record WeaponBench
{
    public Attacker Attacker { get; init; } = new();
    public List<AttackerPreset> Presets { get; init; } = [];
}

/// <summary>A weapon, by the projectile fields that decide what a hit touches and how far a blast reaches.</summary>
[PublicAPI]
public record Attacker
{
    public double Damage { get; init; }
    public string DamageType { get; init; } = string.Empty;
    public bool Shield { get; init; }
    public bool Energy { get; init; }
    public bool Hitpoint { get; init; }
    public double BlastDamage { get; init; }
    public double BlastRange { get; init; }
    public bool BlastDropoff { get; init; }
    public int BlastDropoffTiers { get; init; }
}

/// <summary>A weapon saved under a name, to recall it by.</summary>
[PublicAPI]
public sealed record AttackerPreset : Attacker
{
    public string Id { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
}

/// <summary>
///     The preview's room: what is drawn around the subject, the lights, the camera shots and the
///     toggles. One for the person, across every project.
/// </summary>
[PublicAPI]
public sealed record PreviewRoom
{
    public bool Grid { get; init; }
    public bool Floor { get; init; }
    public double FloorLevel { get; init; }
    public bool Wireframe { get; init; }
    public bool Heat { get; init; }
    public bool HeatDebug { get; init; }
    public bool Bloom { get; init; }

    /// <summary><c>flat</c>, <c>starfield</c> or <c>sky</c>.</summary>
    public string Background { get; init; } = "flat";

    public double DrawDistance { get; init; }
    public PreviewLightRig Lights { get; init; } = new();
    public List<PreviewCameraPreset> CameraPresets { get; init; } = [];
    public List<string> CollapsedPanels { get; init; } = [];
    public List<PreviewCameraBinding> CameraBindings { get; init; } = [];
    public PreviewWind Wind { get; init; } = new();
    public double WeatherIntensity { get; init; }
    public bool Skeleton { get; init; }
    public string BoneLabels { get; init; } = string.Empty;
    public bool FireArcs { get; init; }
    public bool EffectShaders { get; init; }
    public bool Particles { get; init; }
    public double ParticleSpeed { get; init; }
    public string CameraPreset { get; init; } = string.Empty;
}

/// <summary>The three directional lights, the ambient term, the specular colour and the shadow multiplier.</summary>
[PublicAPI]
public sealed record PreviewLightRig
{
    public PreviewDirectionalLight Sun { get; init; } = new();
    public PreviewDirectionalLight Fill1 { get; init; } = new();
    public PreviewDirectionalLight Fill2 { get; init; } = new();
    public PreviewAmbientLight Ambient { get; init; } = new();
    public double[] Specular { get; init; } = [1, 1, 1];
    public double[] Shadow { get; init; } = [1, 1, 1];
}

[PublicAPI]
public sealed record PreviewDirectionalLight
{
    public double Azimuth { get; init; }
    public double Elevation { get; init; }
    public double[] Colour { get; init; } = [1, 1, 1];
    public double Intensity { get; init; }
}

[PublicAPI]
public sealed record PreviewAmbientLight
{
    public double[] Colour { get; init; } = [1, 1, 1];
    public double Intensity { get; init; }
}

/// <summary>A camera shot saved by name; the distance is relative to the subject's radius.</summary>
[PublicAPI]
public sealed record PreviewCameraPreset
{
    public string Id { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public double Distance { get; init; }
    public double Pitch { get; init; }
    public double Yaw { get; init; }
    public string? Bone { get; init; }
}

/// <summary>Which camera shot a subject opens with: by object, by type or by category.</summary>
[PublicAPI]
public sealed record PreviewCameraBinding
{
    public string Id { get; init; } = string.Empty;

    /// <summary><c>object</c>, <c>type</c> or <c>category</c>.</summary>
    public string Kind { get; init; } = string.Empty;

    public string Value { get; init; } = string.Empty;
    public string PresetId { get; init; } = string.Empty;
}

[PublicAPI]
public sealed record PreviewWind
{
    public double Heading { get; init; }
    public double Speed { get; init; }
}