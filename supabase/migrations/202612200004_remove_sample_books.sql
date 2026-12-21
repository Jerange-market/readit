-- Remove the six legacy seeded sample books that predate the external catalog.
-- Related rows (reviews, likes, editions, work_authors, book_links, library
-- entries, reading progress, and reports) cascade from public.works.

update public.upload_submissions
set resulting_work_id = null
where resulting_work_id in (
  '97b1022c-8f79-4d52-810a-1ea761af5970',
  'bb225b72-0d3c-40ef-8323-e39fef64296f',
  '04de9385-8d4e-49d7-9b15-6e786c801b84',
  '7007478d-343d-4dd9-9c7d-541d0ac127a5',
  '1761df57-aaa9-48d3-9352-ece2149cbf81',
  '51d1f87b-455c-44f4-92a4-054e556aadfb'
);

delete from public.works w
where w.id in (
    '97b1022c-8f79-4d52-810a-1ea761af5970',
    'bb225b72-0d3c-40ef-8323-e39fef64296f',
    '04de9385-8d4e-49d7-9b15-6e786c801b84',
    '7007478d-343d-4dd9-9c7d-541d0ac127a5',
    '1761df57-aaa9-48d3-9352-ece2149cbf81',
    '51d1f87b-455c-44f4-92a4-054e556aadfb'
  )
  or (
    w.uploaded_by is null
    and w.source_type is null
    and w.external_source is null
    and w.external_id is null
    and (
      (w.title = 'Frankenstein' and w.author_display = 'Mary Shelley' and w.description = 'The classic tale of a monster.')
      or (w.title = 'Dracula' and w.author_display = 'Bram Stoker' and w.description = 'The original vampire story.')
      or (w.title = 'The Jungle Book' and w.author_display = 'Rudyard Kipling' and w.description = 'Mowgli''s adventures.')
      or (w.title = 'Pride and Prejudice' and w.author_display = 'Jane Austen' and w.description = 'A classic romance.')
      or (w.title = 'Moby Dick' and w.author_display = 'Herman Melville' and w.description = 'The great white whale.')
      or (w.title = '1984' and w.author_display = 'George Orwell' and w.description = 'Big Brother is watching.')
    )
  );

-- Remove author records left behind by the sample books if they have no works.
delete from public.authors a
where a.normalized_name in (
    'mary shelley',
    'bram stoker',
    'rudyard kipling',
    'jane austen',
    'herman melville',
    'george orwell'
  )
  and not exists (
    select 1
    from public.work_authors wa
    where wa.author_id = a.id
  );
