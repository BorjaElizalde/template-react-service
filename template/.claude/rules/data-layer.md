---
paths:
  - "src/shared/api/**"
  - "src/app/api/**"
  - "src/**/api/queries/**"
  - "src/**/hooks/mutations/**"
---
[//]: # (From the react-service template: change the template, not this copy.)

# Data layer (TanStack Query v5)

Shared query options live in `src/shared/api/queries/`, a feature's query options in
`src/features/{feature}/api/queries/`, and the cache tiers in `src/shared/api/cacheTiers.ts`.

## Queries

- Use the v5 names: `gcTime`, which lint enforces over `cacheTime`, and `isPending`, not
  `isLoading`
- A page with several queries collapses them into one `isPending` flag with `useQueries` and
  `combine`, and shows a page skeleton until all of them complete. Otherwise the page shows a
  wrong state for a moment, such as a "no data" banner while a query still loads:

  ```typescript
  const { data, isPending } = useQueries({
    queries: [first, second, third],
    combine: (results) => ({
      data: { first: results[0].data, second: results[1].data ?? [] },
      isPending: results.some((result) => result.isPending),
    }),
  });

  if (isPending) return <PageSkeleton />;
  ```

- In the combined flag, count a query that `enabled` can turn off only while it is on, as in
  `isPending: first.isPending || (showSecond && second.isPending)`, where `showSecond` is the
  value `enabled` reads. A query that is off and has no cached data stays `isPending`, so the page
  would keep its skeleton for every user the query is off for

## Cache tiers

- Pick a tier from `cacheTiers.ts` and spread it. Never write a raw `staleTime` or `gcTime`: the
  tier names how volatile the data is, which is the decision to record, and the timings only
  implement it
- `cacheTiers.ts` is the list of tiers. Do not add a tier for one query
- To pick a tier, judge two things: how stale the user may safely see the data, and how often it
  changes on the server

## Query options factory

Each domain exports one `{entity}Queries` object. Its factories return `queryOptions()`, with keys
in a hierarchy, so that an invalidation can target a whole subtree or one entry. `orders` here is
a made-up entity:

```typescript
export const ordersQueries = {
  all: () => ['orders'],
  lists: () => [...ordersQueries.all(), 'list'],
  list: (api: Client) =>
    queryOptions({
      queryKey: ordersQueries.lists(),
      queryFn: () => api.orders.list(),
      ...CACHE_TIERS.STABLE,
    }),
};
```

`queryKey` and `queryFn` stay together, so that `useQuery`, `prefetchQuery` and `getQueryData`
share one typed source.

## One cache entry per dataset

When pages filter one full list on the client, they share its one cache entry, and a filter costs
no request. Do not add a server-filtered query for the same rows beside it without removing the
full list: two caches of the same rows drift apart.

## Mutations and optimistic updates

- An optimistic update writes the changed field into the list cache in `onMutate`, and `onError`
  rolls it back, so that the interface reacts before the server answers
- A view that reads its entity from the live list cache, and shows something when the value has
  changed since the view opened, compares against a value captured once at mount. The optimistic
  write sets the live entity to the new value at once, so a comparison against the live entity
  always finds no change. A comparison that runs at commit time, before the write, is safe
