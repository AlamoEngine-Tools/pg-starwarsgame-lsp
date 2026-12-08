// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Server.ModBrowser.Pages;

/// <summary>The entry a condition is evaluated for, and what judging its kinds needs.</summary>
/// <param name="Membership">Which unit lists name each object; null leaves a membership kind undecided.</param>
public sealed record PageSubject(
    GameIndex Index,
    GameSymbol Symbol,
    ISchemaProvider Schema,
    KindMembership? Membership);

/// <summary>
///     A condition a page or a dedicated tile applies under (#347): built once, evaluated for each
///     entry.
/// </summary>
public interface ICondition
{
    bool Evaluate(PageSubject subject);
}

/// <summary>
///     The condition language: <see cref="Kind" /> is the leaf; <see cref="And" />, <see cref="Or" />
///     and <see cref="Not" /> combine conditions, nesting as brackets.
/// </summary>
/// <remarks>
///     A kind the index cannot decide does not hold (<see cref="KindMatch.Unknown" /> is false): a case
///     that cannot be judged is passed over for the next, never guessed into.
/// </remarks>
public static class Is
{
    /// <summary>The entry behaves like the kind the schema declares under <paramref name="kind" />.</summary>
    public static ICondition Kind(string kind)
    {
        return new KindCondition(kind);
    }

    /// <summary>Every condition holds.</summary>
    public static ICondition And(params ICondition[] all)
    {
        return new AndCondition(all);
    }

    /// <summary>At least one condition holds.</summary>
    public static ICondition Or(params ICondition[] any)
    {
        return new OrCondition(any);
    }

    /// <summary>The condition does not hold.</summary>
    public static ICondition Not(ICondition condition)
    {
        return new NotCondition(condition);
    }

    private sealed record KindCondition(string Name) : ICondition
    {
        public bool Evaluate(PageSubject subject)
        {
            return subject.Schema.GetKind(Name) is { } kind &&
                   ObjectKinds.Match(subject.Index, subject.Symbol, kind, subject.Membership) == KindMatch.Yes;
        }
    }

    private sealed record AndCondition(ICondition[] All) : ICondition
    {
        public bool Evaluate(PageSubject subject)
        {
            return All.All(c => c.Evaluate(subject));
        }
    }

    private sealed record OrCondition(ICondition[] Any) : ICondition
    {
        public bool Evaluate(PageSubject subject)
        {
            return Any.Any(c => c.Evaluate(subject));
        }
    }

    private sealed record NotCondition(ICondition Condition) : ICondition
    {
        public bool Evaluate(PageSubject subject)
        {
            return !Condition.Evaluate(subject);
        }
    }
}

/// <summary>An ordered case-when: the first case whose condition holds wins; the else takes the rest.</summary>
public sealed class CaseWhen<T>
{
    private readonly List<(ICondition Condition, T Value)> _cases;
    private readonly T? _else;

    private CaseWhen(List<(ICondition, T)> cases, T? otherwise)
    {
        _cases = cases;
        _else = otherwise;
    }

    /// <summary>The first case.</summary>
    public static Builder When(ICondition condition, T value)
    {
        return new Builder([(condition, value)]);
    }

    /// <summary>Every case's value in order, the else last.</summary>
    public IEnumerable<T> Values => _cases.Select(c => c.Value).Append(_else!);

    public T Pick(PageSubject subject)
    {
        foreach (var (condition, value) in _cases)
            if (condition.Evaluate(subject))
                return value;
        return _else!;
    }

    /// <summary>The cases so far; <see cref="Else" /> ends them.</summary>
    public sealed class Builder(List<(ICondition, T)> cases)
    {
        // The next case reads as the first one does: When(...).When(...).Else(...).
        // ReSharper disable once MemberHidesStaticFromOuterClass
        public Builder When(ICondition condition, T value)
        {
            cases.Add((condition, value));
            return this;
        }

        public CaseWhen<T> Else(T value)
        {
            return new CaseWhen<T>(cases, value);
        }
    }
}