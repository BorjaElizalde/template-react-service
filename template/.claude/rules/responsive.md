---
paths:
  - "src/**/*Mobile.tsx"
  - "src/**/*Desktop.tsx"
  - "src/shared/hooks/useIsMobile.ts"
---
[//]: # (From the react-service template: change the template, not this copy.)

# Responsive architecture

## Which technique

Pick the lightest technique that gives the interaction:

| Tier | Technique                   | Use it for                                                  |
| ---- | --------------------------- | ----------------------------------------------------------- |
| 1    | Mobile-first responsive CSS | Spacing, density, grids and minor chrome                    |
| 2    | Container queries           | A reusable component that adapts to the slot that holds it  |
| 3    | One adaptive render branch  | A composition or an interaction model that differs in shape |

- Tier 1 is the default. Tier 2 responds to a component's container. Tier 3 is for a real
  difference in arrangement, such as bottom tabs against top navigation, an accordion against
  master and detail, or a desktop side panel against a mobile detail route
- Never mount both variants and hide one with CSS: the effects and queries of the hidden tree
  still run. A Tier 3 seam renders one arrangement

## Seams, arrangements and leaves

```
Seam                 the one viewport branch: pane sizes, injected behavior
├── FooMobile        arrangement: a mobile-only composition
└── FooDesktop       arrangement: its desktop counterpart
      ↓ both render
    shared leaves    know no viewport; adapt inside with Tier 1 or 2
    shared hooks     business logic and derivations, written once
```

- Branch at a seam, never inside a reusable leaf. A screen has more than one seam when sections
  that are arranged independently really differ
- A seam owns the viewport decision, the pane sizes and the injected behavior. `useIsMobile()`,
  from `@shared/hooks/useIsMobile`, is called only in a seam. A leaf takes props and adapts inside
  with Tier 1 or 2
- Business logic stays in shared hooks and pure derivations. Interaction state that only mobile
  has may wrap a shared mutation, and never repeats a business rule
- The owner computes what depends on the viewport, such as tick density, page size or whether a
  tooltip exists, and passes it down. A leaf does not read the viewport for it
- A Tier 3 composition that renders only on mobile is named `*Mobile.tsx`, and its counterpart
  `*Desktop.tsx`, whatever its size. The name follows where the composition is used, not whether
  it could render elsewhere
- Only its seam, or another mobile arrangement, imports a mobile arrangement at run time
  (`react-service/mobile-import-discipline`). Load lazily a route, a heavy dependency, and code
  that would measurably grow the desktop bundle
- On mobile, prefer a full-screen detail route to a popup or a bottom sheet made from a desktop
  side panel
