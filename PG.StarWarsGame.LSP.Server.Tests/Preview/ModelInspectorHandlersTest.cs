// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using System.Numerics;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Assets.Models;
using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Preview;
using static PG.StarWarsGame.LSP.Assets.Tests.Models.AloChunkFixture;

namespace PG.StarWarsGame.LSP.Server.Tests.Preview;

/// <summary>
///     The model inspector's two requests: what is inside a model, and one page of a sub-mesh's table.
///     Both read the whole model. They ran where the request arrived, so every other request waited for
///     them, and a table read and parsed its model again for every page.
/// </summary>
public sealed class ModelInspectorHandlersTest
{
    private const string Reference = "ship.alo";
    private const string OnDisk = "C:/mod/Data/Art/Models/ship.alo";
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(5);

    /// <summary>How long a handler has to return in; a read that is held waits out <see cref="Patience" />.</summary>
    private static readonly TimeSpan Soon = TimeSpan.FromSeconds(1);

    /// <summary>
    ///     Calls a handler on another thread. The outer task ends when the call has RETURNED its task,
    ///     which is what a caller waits for; the inner one when the answer is there.
    /// </summary>
    private static Task<Task<T>> Call<T>(Func<Task<T>> handle)
    {
        return Task.Factory.StartNew(handle, CancellationToken.None, TaskCreationOptions.DenyChildAttach,
            TaskScheduler.Default);
    }

    /// <summary>A model of one mesh with one sub-mesh of three vertices and one face.</summary>
    private static byte[] Model(string mesh = "HULL")
    {
        return Concat(
            Skeleton(Bone("ROOT", -1, true, Translation(0, 0, 0))),
            Mesh(mesh,
            [
                SubMesh("MeshAlpha.fx", "alD3dVertNU2",
                [
                    MasterVertex(new Vector3(0, 0, 0)), MasterVertex(new Vector3(1, 0, 0)),
                    MasterVertex(new Vector3(0, 1, 0))
                ], [0, 1, 2])
            ]));
    }

    private static (DiskModels Assets, MockFileSystem Disk) AModOnDisk(byte[]? model = null,
        GameAssetTier tier = GameAssetTier.Workspace)
    {
        var disk = new MockFileSystem();
        disk.AddFile(OnDisk, new MockFileData(model ?? Model()));
        return (new DiskModels(disk, tier), disk);
    }

    /// <summary>The inspector's parsed model over a mod's files, counting its parses.</summary>
    private sealed class Inspected(DiskModels assets, MockFileSystem disk, TimeSpan? hold = null) : IDisposable
    {
        private int _parses;

        public PreviewAssetFingerprints Fingerprints { get; } = new(assets, new FileHelper(disk));

        public InspectedModels Models => field ??= new InspectedModels(assets, Fingerprints,
            hold ?? InspectedModels.DefaultHold, bytes =>
            {
                Interlocked.Increment(ref _parses);
                return AloModelReader.Read(bytes);
            });

        /// <summary>How often a model was parsed.</summary>
        public int Parses => Volatile.Read(ref _parses);

        public void Dispose()
        {
            Models.Dispose();
        }
    }

    private static GetSubMeshGeometryHandler Geometry(DiskModels assets, Inspected inspected)
    {
        return new GetSubMeshGeometryHandler(inspected.Models, assets, TestCatalogues.English,
            NullLogger<GetSubMeshGeometryHandler>.Instance);
    }

    private static GetModelDetailHandler Detail(DiskModels assets, Inspected inspected)
    {
        return new GetModelDetailHandler(inspected.Models, assets, TestCatalogues.English,
            NullLogger<GetModelDetailHandler>.Instance);
    }

    private static GetSubMeshGeometryParams Page(int offset)
    {
        return new GetSubMeshGeometryParams
        {
            ModelReference = Reference, MeshIndex = 0, SubMeshIndex = 0, Table = "vertices", Offset = offset, Count = 1
        };
    }

    [Fact]
    public async Task TwoPagesOfOneTable_ReadAndParseTheFileOnce()
    {
        var (assets, disk) = AModOnDisk();
        using var inspected = new Inspected(assets, disk);
        var handler = Geometry(assets, inspected);

        var first = await handler.Handle(Page(0), TestContext.Current.CancellationToken);
        var second = await handler.Handle(Page(1), TestContext.Current.CancellationToken);

        Assert.Null(first.Error);
        Assert.Null(second.Error);
        Assert.NotNull(second.Page);
        Assert.Equal(1, assets.Reads);
        Assert.Equal(1, inspected.Parses);
    }

    [Fact]
    public async Task TheDetailAndAPage_ComeOffOneParse()
    {
        var (assets, disk) = AModOnDisk();
        using var inspected = new Inspected(assets, disk);

        var detail = await Detail(assets, inspected).Handle(new GetModelDetailParams { ModelReference = Reference },
            TestContext.Current.CancellationToken);
        var page = await Geometry(assets, inspected).Handle(Page(0), TestContext.Current.CancellationToken);

        Assert.NotNull(detail.Detail);
        Assert.NotNull(page.Page);
        Assert.Equal(1, inspected.Parses);
    }

    // An archive's entry has no stamp of its own: it is read for its hash, and parsed once all the same.
    [Fact]
    public async Task TwoPagesOfAModelInAnArchive_ParseItOnce()
    {
        var (assets, disk) = AModOnDisk(tier: GameAssetTier.Archive);
        using var inspected = new Inspected(assets, disk);
        var handler = Geometry(assets, inspected);

        await handler.Handle(Page(0), TestContext.Current.CancellationToken);
        await handler.Handle(Page(1), TestContext.Current.CancellationToken);

        Assert.Equal(2, assets.Reads);
        Assert.Equal(1, inspected.Parses);
    }

    [Fact]
    public async Task AFileThatChanged_IsReadAndParsedAgain()
    {
        var (assets, disk) = AModOnDisk();
        using var inspected = new Inspected(assets, disk);
        var handler = Detail(assets, inspected);
        var request = new GetModelDetailParams { ModelReference = Reference };
        var before = await handler.Handle(request, TestContext.Current.CancellationToken);

        // As the file watcher reports a write: forgotten by path, whatever its time stamp says.
        await disk.File.WriteAllBytesAsync(OnDisk, Model("TURRET"), TestContext.Current.CancellationToken);
        inspected.Fingerprints.Forget([OnDisk]);
        var after = await handler.Handle(request, TestContext.Current.CancellationToken);

        Assert.Equal("HULL", Assert.Single(before.Detail!.Meshes).Name);
        Assert.Equal("TURRET", Assert.Single(after.Detail!.Meshes).Name);
        Assert.Equal(2, inspected.Parses);
    }

    // The largest model measured holds 63 MB parsed. It is not kept for an inspector left open.
    [Fact]
    public async Task TheParsedModel_IsLetGo_OnceNothingAsksForIt()
    {
        var (assets, disk) = AModOnDisk();
        using var inspected = new Inspected(assets, disk, TimeSpan.FromMilliseconds(50));

        await Geometry(assets, inspected).Handle(Page(0), TestContext.Current.CancellationToken);
        Assert.Equal(1, inspected.Parses);
        var deadline = DateTime.UtcNow + Patience;
        while (inspected.Models.Holds && DateTime.UtcNow < deadline)
            await Task.Delay(20, TestContext.Current.CancellationToken);

        Assert.False(inspected.Models.Holds);
        await Geometry(assets, inspected).Handle(Page(1), TestContext.Current.CancellationToken);
        Assert.Equal(2, inspected.Parses);
    }

    [Fact]
    public async Task AModelThatResolvesNowhere_IsSaidToBeNotFound()
    {
        var disk = new MockFileSystem();
        var assets = new DiskModels(disk, GameAssetTier.Workspace);
        using var inspected = new Inspected(assets, disk);

        var detail = await Detail(assets, inspected).Handle(new GetModelDetailParams { ModelReference = Reference },
            TestContext.Current.CancellationToken);
        var page = await Geometry(assets, inspected).Handle(Page(0), TestContext.Current.CancellationToken);

        Assert.Null(detail.Detail);
        Assert.Contains(Reference, detail.Error);
        Assert.Null(page.Page);
        Assert.Contains(Reference, page.Error);
    }

    [Fact]
    public async Task AFileThatIsNoModel_IsSaidToBeUnreadable_AndNotKept()
    {
        var (assets, disk) = AModOnDisk([1, 2, 3, 4, 5, 6, 7, 8, 9]);
        using var inspected = new Inspected(assets, disk);

        var page = await Geometry(assets, inspected).Handle(Page(0), TestContext.Current.CancellationToken);

        Assert.Null(page.Page);
        Assert.Contains(Reference, page.Error);
        Assert.False(inspected.Models.Holds);
    }

    [Fact]
    public async Task APageOfASubMeshTheModelDoesNotHave_SaysWhichPart()
    {
        var (assets, disk) = AModOnDisk();
        using var inspected = new Inspected(assets, disk);

        var page = await Geometry(assets, inspected).Handle(Page(0) with { MeshIndex = 7 },
            TestContext.Current.CancellationToken);

        Assert.Null(page.Page);
        Assert.NotNull(page.Error);
    }

    // A handler that reads on the request's own thread holds every other request until it is done.
    [Fact]
    public async Task APageRequest_ReturnsBeforeItsModelIsRead()
    {
        var (assets, disk) = AModOnDisk();
        using var inspected = new Inspected(assets, disk);
        using var hold = new ManualResetEventSlim(false);
        assets.Hold = hold;
        var handler = Geometry(assets, inspected);

        var handed = Call(() => handler.Handle(Page(0), CancellationToken.None));
        var returned = await Task.WhenAny(handed, Task.Delay(Soon, TestContext.Current.CancellationToken)) == handed;
        hold.Set();

        Assert.True(returned, "The handler did not return while its model was still being read.");
        Assert.Null((await await handed).Error);
    }

    [Fact]
    public async Task ADetailRequest_ReturnsBeforeItsModelIsRead()
    {
        var (assets, disk) = AModOnDisk();
        using var inspected = new Inspected(assets, disk);
        using var hold = new ManualResetEventSlim(false);
        assets.Hold = hold;
        var handler = Detail(assets, inspected);

        var handed = Call(() =>
            handler.Handle(new GetModelDetailParams { ModelReference = Reference }, CancellationToken.None));
        var returned = await Task.WhenAny(handed, Task.Delay(Soon, TestContext.Current.CancellationToken)) == handed;
        hold.Set();

        Assert.True(returned, "The handler did not return while its model was still being read.");
        Assert.NotNull((await await handed).Detail);
    }

    /// <summary>The models of a mod on a disk, counting every read and holding one where a test says so.</summary>
    private sealed class DiskModels(MockFileSystem disk, GameAssetTier tier) : IGameAssetResolver
    {
        private int _reads;

        /// <summary>How often a file's bytes were read.</summary>
        public int Reads => Volatile.Read(ref _reads);

        /// <summary>A read waits for this, when a test sets one.</summary>
        public ManualResetEventSlim? Hold { get; set; }

        public GameAssetTiers Tiers => new(1, false, false, 0);

        public GameAssetLocation? Locate(string gameRelativePath)
        {
            var path = "C:/mod/" + gameRelativePath;
            return disk.File.Exists(path)
                ? new GameAssetLocation(gameRelativePath, path, tier)
                : null;
        }

        public byte[]? Read(string gameRelativePath)
        {
            return Locate(gameRelativePath) is { } location ? Read(location) : null;
        }

        public byte[]? Read(GameAssetLocation location)
        {
            Interlocked.Increment(ref _reads);
            Hold?.Wait(Patience);
            return disk.File.Exists(location.ResolvedPath) ? disk.File.ReadAllBytes(location.ResolvedPath) : null;
        }
    }
}
