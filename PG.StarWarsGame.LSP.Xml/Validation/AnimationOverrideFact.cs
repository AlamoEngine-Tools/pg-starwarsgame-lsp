// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     An object writes an animation override tag (<c>Land_Model_Anim_Override_Name</c> or
///     <c>Space_Model_Anim_Override_Name</c>). The position is that tag's value.
/// </summary>
/// <remarks>
///     Carries only the object and the tag: the model the override animates is often inherited, so the
///     handler resolves the effective object.
/// </remarks>
public sealed record AnimationOverrideFact(
    string DocumentUri,
    int Line,
    int Column,
    int Length,
    string ObjectId,
    string OverrideTag
) : XmlFact(DocumentUri, Line, Column, Length);
