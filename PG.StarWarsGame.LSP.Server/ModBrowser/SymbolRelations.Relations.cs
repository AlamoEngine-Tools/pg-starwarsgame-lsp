// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Server.ModBrowser;

/// <summary>
///     The relations of the index's entries, each a class (#497): a page of its entry's dossier, or
///     a reference. What an entry owns is a page - a model's clips, an enum's values, a type's tags,
///     and the model a clip is of. What leads to other entries is a reference - what an entry names,
///     what names or uses it, the definitions it replaces.
/// </summary>
public sealed partial class SymbolRelations
{
    /// <summary>
    ///     The pages the index's entries have. A page is declared once and asked on any path, so it
    ///     works over whichever relations are current when it is asked.
    /// </summary>
    /// <param name="current">The relations of the index as it is now.</param>
    public static IReadOnlyList<DossierPage> PagesOver(Func<SymbolRelations> current)
    {
        return [new ModelClips(current), new ClipModel(current), new EnumValues(current), new TypeTags(current)];
    }

    // The relations an asset, a script or a schema element has, in the order the panel shows them:
    // its pages, then its references.
    private IReadOnlyList<IDossierRelation> RelationsOf(string page)
    {
        IReadOnlyList<DossierReference> references = page switch
        {
            "models" => [new ModelParticleSystems(this), new NamedTextures(this), new ObjectsUsing(this)],
            "particleSystems" => [new NamedTextures(this), new ParticleSystemUsers(this)],
            "animations" => [new ClipPlayers(this, false), new ClipPlayers(this, true)],
            "textures" => [new TextureUsers(this)],
            "audio" => [new ObjectsUsing(this)],
            "luaScripts" => [new ScriptLoaders(this), new ScriptRequires(this)],
            "enums" => [new EnumUsers(this)],
            "enumValues" => [new EnumValueUsers(this)],
            "behaviours" => [new ObjectsOfKind(this)],
            _ => []
        };
        return [.. PagesOver(() => this).Where(p => p.Kind == page), .. references];
    }

    // What a relation lists for one entry, each row once. A page is asked as at the root of its
    // entry's dossier: the entry is all its path holds.
    private static List<SymbolRow> RowsOf(IDossierRelation relation, SymbolRow entry)
    {
        var rows = relation switch
        {
            DossierReference reference => reference.Rows(entry),
            DossierPage page => page.Rows(new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
                { [page.Kind] = entry.Id }),
            _ => []
        };
        return [.. rows.DistinctBy(r => r.Id)];
    }

    /// <summary>A page of an asset or a schema element: the kind it sits beneath is the page that lists it.</summary>
    private abstract class IndexPage(Func<SymbolRelations> current) : DossierPage
    {
        public override IReadOnlyList<SymbolRow> Rows(IReadOnlyDictionary<string, string> bound)
        {
            var on = current();
            return bound.TryGetValue(Kind, out var id) && on.Entry(Kind, id) is { } entry
                ? [.. Of(on, entry).DistinctBy(r => r.Id)]
                : [];
        }

        protected abstract IEnumerable<SymbolRow> Of(SymbolRelations on, SymbolRow entry);
    }

    private sealed class ModelClips(Func<SymbolRelations> current) : IndexPage(current)
    {
        public override string Kind => "models";
        public override string Key => Animations;
        public override string Lists => "animations";

        protected override IEnumerable<SymbolRow> Of(SymbolRelations on, SymbolRow entry)
        {
            return on.ClipsOf(entry);
        }
    }

    /// <summary>The model an animation is of, on every path: beneath that model it lists it again.</summary>
    private sealed class ClipModel(Func<SymbolRelations> current) : IndexPage(current)
    {
        public override string Kind => "animations";
        public override string Key => Model;
        public override string Lists => "models";

        protected override IEnumerable<SymbolRow> Of(SymbolRelations on, SymbolRow entry)
        {
            return on.ModelOf(entry.Name);
        }
    }

    private sealed class EnumValues(Func<SymbolRelations> current) : IndexPage(current)
    {
        public override string Kind => "enums";
        public override string Key => Values;
        public override string Lists => "enumValues";

        protected override IEnumerable<SymbolRow> Of(SymbolRelations on, SymbolRow entry)
        {
            return on.OwnedBy(entry, "enumValues");
        }
    }

    private sealed class TypeTags(Func<SymbolRelations> current) : IndexPage(current)
    {
        public override string Kind => "schemaTypes";
        public override string Key => Tags;
        public override string Lists => "schemaTags";

        protected override IEnumerable<SymbolRow> Of(SymbolRelations on, SymbolRow entry)
        {
            return on.OwnedBy(entry, "schemaTags");
        }
    }

    /// <summary>A reference of an index entry, over the relations it was listed by.</summary>
    private abstract class IndexReference(SymbolRelations on) : DossierReference
    {
        protected SymbolRelations On { get; } = on;

        /// <summary>
        ///     Whether listing it reads every object's tags: it is then counted only once something
        ///     has asked for its rows, never on opening its entry.
        /// </summary>
        public virtual bool NeedsEveryObject => false;

        /// <summary>What reading every object's tags for it is kept under, on the index: asked for once, it counts.</summary>
        public virtual string EveryObjectKey => AssetUsersKey;
    }

    private sealed class ModelParticleSystems(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => ModelParticles;
        public override string Lists => "particleSystems";

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.ParticleSystemsOf(entry)];
        }
    }

    /// <summary>The textures a model or a particle system names.</summary>
    private sealed class NamedTextures(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => Textures;
        public override string Lists => "textures";

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.TexturesOf(entry)];
        }
    }

    /// <summary>The objects whose tags name a model or a sample.</summary>
    private sealed class ObjectsUsing(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => UsedBy;
        public override string? Lists => null;
        public override bool NeedsEveryObject => true;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.Users(entry.Name)];
        }
    }

    /// <summary>The models that carry a particle system, then the objects whose tags name it.</summary>
    private sealed class ParticleSystemUsers(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => UsedBy;
        public override string? Lists => null;
        public override bool NeedsEveryObject => true;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.ModelsCarrying(entry.Name).Concat(On.Users(entry.Name))];
        }
    }

    /// <summary>The models that name a texture, then the objects whose tags do.</summary>
    private sealed class TextureUsers(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => UsedBy;
        public override string? Lists => null;
        public override bool NeedsEveryObject => true;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.ModelsNaming(entry.Name).Concat(On.Users(entry.Name))];
        }
    }

    private sealed class ScriptLoaders(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => LoadedBy;

        /// <summary>Of several kinds: the objects that name a script, and the stories and battles that attach it.</summary>
        public override string? Lists => null;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.LoadersOf(entry)];
        }
    }

    private sealed class ScriptRequires(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => Requires;
        public override string Lists => "luaScripts";

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.RequiredBy(entry)];
        }
    }

    /// <summary>
    ///     The objects that play a clip (#293): as their own model's, or through their animation override.
    /// </summary>
    private sealed class ClipPlayers(SymbolRelations on, bool throughOverride) : IndexReference(on)
    {
        public override string Key => throughOverride ? PlayedThroughOverride : PlayedBy;
        public override string Lists => GameObjects;
        public override bool NeedsEveryObject => true;
        public override string EveryObjectKey => ClipPlayersKey;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.PlayersOf(entry, throughOverride)];
        }
    }

    /// <summary>The tags typed with an enum.</summary>
    private sealed class EnumUsers(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => UsedBy;
        public override string Lists => "schemaTags";

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.TagsTypedWith(entry.Name)];
        }
    }

    /// <summary>A value's users, as the parser records each tag holding it - rename's own references.</summary>
    private sealed class EnumValueUsers(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => UsedBy;
        public override string? Lists => null;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.ObjectsReferencing("enum:" + entry.Id)];
        }
    }

    /// <summary>The game objects that behave as a kind.</summary>
    private sealed class ObjectsOfKind(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => Objects;
        public override string Lists => GameObjects;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return [.. On.ObjectsOf(entry)];
        }
    }

    /// <summary>What an object's tags name, one relation by what it is: models, hardpoints and the rest.</summary>
    private sealed class NamedByTags(SymbolRelations on, string key) : IndexReference(on)
    {
        public override string Key => key;
        public override string? Lists => ListOfTagRelation(key);

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return On.NamedRows(key, On.TagRelations(entry).Named.GetValueOrDefault(key) ?? []);
        }
    }

    /// <summary>The objects whose definitions name this one.</summary>
    private sealed class ObjectsNamingIt(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => ReferencedBy;
        public override string? Lists => null;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return On.ObjectsNaming(entry);
        }
    }

    /// <summary>The definitions the one the game uses replaces.</summary>
    private sealed class OverriddenDefinitions(SymbolRelations on) : IndexReference(on)
    {
        public override string Key => Overrides;

        /// <summary>None: an override is listed by its own entry's kind, which the relation does not know.</summary>
        public override string? Lists => null;

        public override IReadOnlyList<SymbolRow> Rows(SymbolRow entry)
        {
            return On.OverrideRows(entry);
        }
    }
}