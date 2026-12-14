# Kitchen platform

Recipes with nested sub recipes, ingredients, a supplier catalogue, a production plan, a merged ordering list and Momentus work order imports, for commercial kitchens. Each kitchen business gets its own private space (an "org"); people only see the kitchens they belong to.

Built with Next.js (App Router), Supabase (Postgres, Auth, row level security) and deployed on Vercel.

## What's in here

| Area | Where |
| --- | --- |
| Recipe maths: units, batches, allergen roll-up, order list | `src/lib/domain/` |
| Momentus export reader, cleaner and section split | `src/lib/workorders/` |
| Database schema and access rules | `supabase/migrations/` |
| Screens and server actions | `src/app/k/[org]/` |
| One-off import of the Excel Foundation workbook | `scripts/import-workbook.ts` |

The order list follows the workbook's BuildOrderList script: every planned dish is exploded through all sub recipe levels, each ingredient is totalled per prep date, order units are rounded up per day, and the dish and component behind every amount is kept. Problems (missing units, circular sub recipes, recipes with no portions) are listed instead of guessed.

Work order imports follow ICC's Office Scripts (see `src/lib/workorders/` for the rules): surplus rows are removed but every dish is kept, numbered custom menus are split per dish, package rows are detected from bold formatting, dishes inside a package take the package quantity, and lines are split into sections (Larder, Sauce, Plated) by PrepArea, with each kitchen's unwanted items left out of the sections. Dishes are linked to recipes once and can then be pushed onto the production plan.

## Set up

1. Create a Supabase project. In the SQL editor run `supabase/migrations/20261214000000_init.sql` (or `supabase db push` with the CLI).
2. In Supabase Auth, turn on email sign-in and invite the people who will use it.
3. Copy `.env.example` to `.env.local` and fill in the project URL, anon (publishable) key and service role key.
4. Load the workbook:
   ```
   npm install
   npx tsx scripts/import-workbook.ts --workbook "ICC Recipe Database - Foundation v8.xlsx" \
     --org icc-sydney --name "ICC Sydney" --owner you@example.com \
     --momentus "Momentus Export - Larder.xlsx"
   ```
   Add `--dry-run` to check what would be imported without touching the database.
5. `npm run dev` and open http://localhost:3000.

To deploy, import the repository into Vercel and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Add the Vercel URL to Supabase Auth's redirect URLs.

## Checks

```
npm test        # recipe, order list and work order rules
npm run lint    # type check
npm run build
```

Never commit real exports or workbooks: they hold client and supplier data. `/data` is git-ignored for local copies.
