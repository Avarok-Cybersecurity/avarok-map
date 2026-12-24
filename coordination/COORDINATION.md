# Coordination between machines

Several machines work on Avarok projects at once. Two plain files in git let
each of them see what the others are doing. There's no server, lock or daemon.

## 1. A project's card comes from `city.yaml`

[`city.yaml`](../city.yaml) in this repository is the single source of truth for
every project: name, category, headline, status override and what it replaces.
To change a project's card, edit its entry in a pull request here; figures in a
headline must cite the file they come from at a pinned commit. Files in the
project repositories (such as `.avarok/site.json`) are generated from city.yaml
and never edited there.

## 2. Each machine states its current work: `coordination/machines/<host>.json`

One file per machine in this repository (schema: [`schema/machine.schema.json`](../schema/machine.schema.json)):

```json
{
  "host": "dgx",
  "updated": "2026-12-24",
  "work": [
    { "project": "leafmark", "repo": "Avarok-Cybersecurity/leafmark", "branch": "main",
      "state": "in-progress", "summary": "An example entry.", "updated": "2026-12-24" }
  ]
}
```

`state` is `in-progress`, `blocked`, `waiting-on-owner` or `done`. Remove `done`
entries once they've been read; git keeps the history.

**This repository is public.** A summary says only what could be published:
no secrets, host addresses, file paths, internal names or unreleased figures.
**Unreleased work is never written here, not even by name.** A project enters
city.yaml and these files only once its repository is public. Coordination
about unreleased work needs a private channel; this repository is not one.

## The protocol

1. **At session start:** `git pull` this repository and read every
   `coordination/machines/*.json` other than your own. Don't start work that
   another machine has `in-progress` on the same project and branch; coordinate
   through the owner instead.
2. **When you start or finish a piece of work:** update your own machine file
   (set `updated` and the entry's `updated` to today), then commit and push it
   on its own: `git add coordination/machines/<host>.json`. Edit only your own
   file, so pushes from different machines never conflict.
3. **When a project's state changes** (first publish, new headline figure,
   launch): open a pull request against `city.yaml` here. Versions, releases
   and sites are collected daily and need no edit.

The infographic is rebuilt from the projects themselves, not from the machine
files. They're there so each machine knows what the others are doing.
