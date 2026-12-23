// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     The two checks a handler's result passes where it is stamped - in
///     <see cref="XmlDiagnosticsHandler{TFact}" /> and, for an implementation of the bare interface,
///     in <see cref="XmlDiagnosticsHandlerRegistry" />: it reaches the client with a code (#68), and a
///     level it names says something.
/// </summary>
/// <remarks>
///     On in a Debug build, and in any build whose host sets <see cref="SwitchName" />. Every test
///     project sets it (<c>Directory.Build.props</c>), so the Release build CI tests is checked as
///     well. A shipped server sets nothing: a user never meets a check, and a result costs one field
///     read.
/// </remarks>
internal static class XmlResultChecks
{
    /// <summary>The <see cref="AppContext" /> switch that turns the checks on outside a Debug build.</summary>
    public const string SwitchName = "PG.StarWarsGame.LSP.Xml.CheckDiagnosticResults";

    // A field in every build: outside a Debug build its value is read from the host once, at start.
    // ReSharper disable once ConvertToConstant.Local
    private static readonly bool Enabled =
#if DEBUG
        true;
#else
        AppContext.TryGetSwitch(SwitchName, out var on) && on;
#endif

    /// <summary>
    ///     Every result carries an id: its own, or its handler's
    ///     <see cref="IXmlDiagnosticsHandler.DefaultId" />.
    /// </summary>
    public static void ThrowIfIdless(IXmlDiagnosticsHandler handler, XmlDiagnosticResult result)
    {
        if (Enabled && result.Id is null && handler.DefaultId is null)
            throw new InvalidOperationException(
                $"{handler.GetType().Name} returned a result without an id and declares no default id. "
                + "Name the result's id, or declare the DefaultId every result of the handler shares.");
    }

    /// <summary>
    ///     A level written at a call site means a promotion or demotion. One equal to the id's default
    ///     says nothing, and stops following the id when its default changes.
    /// </summary>
    /// <remarks>
    ///     Checked only for a result that names its id: a result left to the default id can come from
    ///     a base class several handlers share, whose level is right for one and the default of
    ///     another.
    /// </remarks>
    public static void ThrowIfLevelRestatesDefault(IXmlDiagnosticsHandler handler, XmlDiagnosticResult result)
    {
        if (Enabled && result is { Id: { } id, Level: { } level } && level == id.DefaultLevel)
            throw new InvalidOperationException(
                $"{handler.GetType().Name} sets Level {level} on {id}, which is that id's default level. "
                + "Remove the Level argument.");
    }
}
