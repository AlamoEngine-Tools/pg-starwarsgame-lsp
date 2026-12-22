// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;
using Microsoft.Extensions.Logging;
using Semver;

namespace PG.StarWarsGame.LSP.Schema.Versioning;

/// <summary>How a schema's declared version relates to what this server understands.</summary>
public enum SchemaVersionCompatibility
{
    /// <summary>Inside the supported range - load normally.</summary>
    Supported,

    /// <summary>
    ///     No <c>schemaVersion</c> in the manifest. Every schema published before the field existed
    ///     looks like this, so it loads without user-facing noise.
    /// </summary>
    Unversioned,

    /// <summary>
    ///     The supported major, outside the range by minor or patch - an older schema. Loads: the
    ///     server knows more than the schema uses, so tags it expects are merely absent. Missing tags
    ///     mean no validation for them, never wrong validation.
    /// </summary>
    OutOfRange,

    /// <summary>
    ///     A newer major. The contract changed in a way this server does not implement, so it would
    ///     misread files. Refuses to load.
    /// </summary>
    Unsupported,

    /// <summary>Not parseable as semver - compatibility cannot be established, so refuses to load.</summary>
    Malformed,

    /// <summary>
    ///     An older major. Its files use a shape this server no longer reads, so loading it would fail
    ///     in the middle of parsing. Refuses to load.
    /// </summary>
    Retired,

    /// <summary>
    ///     A manifest that is there and cannot be read, so no version can be checked. Refuses to load.
    /// </summary>
    ManifestUnreadable,

    /// <summary>
    ///     Downloaded files that do not hash to what their manifest declares: another state of the source
    ///     than the manifest, or a download cut short. Refuses to load.
    /// </summary>
    ContentMismatch
}

/// <summary>
///     The outcome of checking a schema manifest's <c>schemaVersion</c> against this server.
/// </summary>
/// <param name="Compatibility">What the version means for loading.</param>
/// <param name="DeclaredVersion">Verbatim value from the manifest; null when absent.</param>
/// <param name="SupportedRange">The range this server was checked against.</param>
/// <remarks>
///     No text: the server writes what a reader is told from the verdict and the two versions, in the
///     reader's language.
/// </remarks>
[PublicAPI]
public sealed record SchemaVersionCheck(
    SchemaVersionCompatibility Compatibility,
    string? DeclaredVersion,
    string SupportedRange)
{
    /// <summary>False only where loading would produce results the server cannot stand behind.</summary>
    public bool CanLoad =>
        Compatibility is not (SchemaVersionCompatibility.Unsupported or SchemaVersionCompatibility.Malformed
            or SchemaVersionCompatibility.Retired or SchemaVersionCompatibility.ManifestUnreadable
            or SchemaVersionCompatibility.ContentMismatch);

    /// <summary>Writes the check to the log: a refusal as an error, an older schema as a warning.</summary>
    public void WriteTo(ILogger logger)
    {
        if (!CanLoad)
            logger.LogError("Schema rejected: {Compatibility}, version {Version}, supported {Range}",
                Compatibility, DeclaredVersion ?? "-", SupportedRange);
        else if (Compatibility == SchemaVersionCompatibility.OutOfRange)
            logger.LogWarning(
                "Schema version {Version} is older than the supported {Range}; tags added since have no validation or completion",
                DeclaredVersion, SupportedRange);
    }
}

/// <summary>
///     Compares a schema's declared <c>schemaVersion</c> against the range this server implements.
///     <para>
///         The version describes the schema <em>contract</em>, not its contents. MAJOR changes when
///         the server must understand something new or it will misread files (a file's shape
///         changing, a value being removed or renamed); MINOR when values are added to
///         <c>referenceKind</c> / <c>semanticType</c> / <c>type</c> or a manifest category appears,
///         which an older server survives with reduced capability; PATCH for content alone.
///     </para>
///     <para>
///         Only MAJOR can make the server actively wrong, so only MAJOR blocks loading.
///     </para>
/// </summary>
public static class SchemaVersionGate
{
    /// <summary>npm-style range of schema contract versions this server implements.</summary>
    public const string SupportedRange = ">=3.0.0 <4.0.0";

    /// <summary>
    ///     Highest MAJOR covered by <see cref="SupportedRange" />. Declared separately because a
    ///     range answers "is this in?" but not "which side is it out on", and the two directions
    ///     have opposite outcomes. <c>SchemaVersionGateTest.SupportedRange_AgreesWith_HighestSupportedMajor</c>
    ///     keeps them in step.
    /// </summary>
    public const int HighestSupportedMajor = 3;

    public static SchemaVersionCheck Check(string? declaredVersion, string supportedRange = SupportedRange)
    {
        if (string.IsNullOrWhiteSpace(declaredVersion))
            return new SchemaVersionCheck(SchemaVersionCompatibility.Unversioned, null, supportedRange);

        var raw = declaredVersion.Trim();

        if (!SemVersion.TryParse(raw, SemVersionStyles.Strict, out var version))
            return new SchemaVersionCheck(SchemaVersionCompatibility.Malformed, raw, supportedRange);

        var range = SemVersionRange.ParseNpm(supportedRange);
        if (range.Contains(version))
            return new SchemaVersionCheck(SchemaVersionCompatibility.Supported, raw, supportedRange);

        if (version.Major > HighestSupportedMajor)
            return new SchemaVersionCheck(SchemaVersionCompatibility.Unsupported, raw, supportedRange);

        // An older MAJOR is refused too, and for the same reason as a newer one: MAJOR means the
        // file's shape changed, so the parser cannot read it - not that it holds fewer tags. This
        // used to load, which was right while every change was additive; 2.0.0 removed a shape, and
        // a schema that still uses it would load here and then fail in the middle of parsing, which
        // is precisely the outcome this gate exists to prevent.
        if (version.Major < HighestSupportedMajor)
            return new SchemaVersionCheck(SchemaVersionCompatibility.Retired, raw, supportedRange);

        // Same major, outside the range only by minor or patch: the server knows more than the
        // schema uses, so tags it expects are merely absent. Missing tags mean no validation for
        // them, never wrong validation.
        return new SchemaVersionCheck(SchemaVersionCompatibility.OutOfRange, raw, supportedRange);
    }
}