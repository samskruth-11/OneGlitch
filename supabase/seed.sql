-- Demo data: 3 fictional shops. Every name, product and price here is made up.
-- Safe to run more than once: rows are matched on their slugs and skipped if
-- they already exist (on conflict do nothing), so nothing is duplicated.
-- English names only: the app is English only (DECISIONS 2026-12-13).
-- Prices are in paise: 4000 = Rs 40.00.

insert into public.shops (slug, name, city) values
  ('kesari-oven', 'Kesari Oven', 'Hubballi'),
  ('tulasi-kirana', 'Tulasi Kirana', 'Dharwad'),
  ('mallige-flowers', 'Mallige Flowers', 'Mysuru')
on conflict (slug) do nothing;

-- Categories are looked up by shop slug, so no ids are hard-coded.
insert into public.categories (shop_id, slug, name, sort)
select s.id, v.slug, v.name::jsonb, v.sort
from (values
  ('kesari-oven', 'breads', '{"en": "Breads"}', 1),
  ('kesari-oven', 'cakes', '{"en": "Cakes"}', 2),
  ('kesari-oven', 'biscuits', '{"en": "Biscuits"}', 3),
  ('tulasi-kirana', 'rice-and-flour', '{"en": "Rice and flour"}', 1),
  ('tulasi-kirana', 'dals', '{"en": "Dals"}', 2),
  ('tulasi-kirana', 'oil-and-ghee', '{"en": "Oil and ghee"}', 3),
  ('mallige-flowers', 'loose-flowers', '{"en": "Loose flowers"}', 1),
  ('mallige-flowers', 'bouquets', '{"en": "Bouquets"}', 2),
  ('mallige-flowers', 'garlands', '{"en": "Garlands"}', 3)
) as v (shop_slug, slug, name, sort)
join public.shops s on s.slug = v.shop_slug
on conflict (shop_id, slug) do nothing;

-- A few products are out of stock on purpose, to show the "Out of stock" label.
-- image_path follows one convention, <shop-slug>/<product-slug>.avif inside the
-- product-images Storage bucket; `npm run images:upload` puts the photos at
-- exactly those paths (Step 20).
insert into public.products
  (shop_id, category_id, slug, name, description, price_paise, in_stock, image_path)
select s.id, c.id, v.slug, v.name::jsonb, v.description::jsonb, v.price_paise, v.in_stock,
       v.shop_slug || '/' || v.slug || '.avif'
from (values
  -- Kesari Oven (bakery)
  ('kesari-oven', 'breads', 'ladi-pav-6', '{"en": "Ladi pav (6 pcs)"}',
    '{"en": "Soft pav baked every morning."}', 4000, true),
  ('kesari-oven', 'breads', 'milk-bread-400g', '{"en": "Milk bread, 400 g"}',
    '{"en": "Sliced white sandwich loaf."}', 4500, true),
  ('kesari-oven', 'breads', 'brown-bread-400g', '{"en": "Brown bread, 400 g"}',
    '{"en": "Sliced whole wheat loaf."}', 5500, true),
  ('kesari-oven', 'cakes', 'plum-cake-500g', '{"en": "Plum cake, 500 g"}',
    '{"en": "Dense fruit cake with raisins and cashews."}', 32000, false),
  ('kesari-oven', 'cakes', 'black-forest-500g', '{"en": "Black forest cake, 500 g"}',
    '{"en": "Chocolate sponge with cream and cherries. Order a day ahead."}', 45000, true),
  ('kesari-oven', 'cakes', 'vanilla-cupcake', '{"en": "Vanilla cupcake"}',
    '{"en": "Single cupcake with buttercream."}', 3000, true),
  ('kesari-oven', 'biscuits', 'benne-biscuit-200g', '{"en": "Benne biscuit, 200 g"}',
    '{"en": "Crisp butter biscuits."}', 9000, true),
  ('kesari-oven', 'biscuits', 'nankhatai-250g', '{"en": "Nankhatai, 250 g"}',
    '{"en": "Cardamom shortbread."}', 12000, true),

  -- Tulasi Kirana (grocery)
  ('tulasi-kirana', 'rice-and-flour', 'sona-masoori-5kg', '{"en": "Sona masoori rice, 5 kg"}',
    '{"en": "Everyday rice."}', 42000, true),
  ('tulasi-kirana', 'rice-and-flour', 'wheat-atta-5kg', '{"en": "Wheat atta, 5 kg"}',
    '{"en": "Whole wheat flour for chapati."}', 26000, true),
  ('tulasi-kirana', 'rice-and-flour', 'jaggery-1kg', '{"en": "Jaggery, 1 kg"}',
    '{"en": "Block jaggery."}', 7000, true),
  ('tulasi-kirana', 'dals', 'toor-dal-1kg', '{"en": "Toor dal, 1 kg"}',
    '{"en": "Split pigeon peas."}', 16000, true),
  ('tulasi-kirana', 'dals', 'moong-dal-1kg', '{"en": "Moong dal, 1 kg"}',
    '{"en": "Split yellow moong."}', 14000, true),
  ('tulasi-kirana', 'dals', 'chana-dal-1kg', '{"en": "Chana dal, 1 kg"}',
    '{"en": "Split Bengal gram."}', 9500, false),
  ('tulasi-kirana', 'oil-and-ghee', 'groundnut-oil-1l', '{"en": "Groundnut oil, 1 litre"}',
    '{"en": "Filtered groundnut oil."}', 19000, true),
  ('tulasi-kirana', 'oil-and-ghee', 'ghee-500ml', '{"en": "Ghee, 500 ml"}',
    '{"en": "Cow ghee."}', 33000, true),

  -- Mallige Flowers (florist)
  ('mallige-flowers', 'loose-flowers', 'jasmine-string-1m', '{"en": "Jasmine string, 1 metre"}',
    '{"en": "Fresh mallige, strung this morning."}', 6000, true),
  ('mallige-flowers', 'loose-flowers', 'kanakambara-string-1m', '{"en": "Kanakambara string, 1 metre"}',
    '{"en": "Orange firecracker flowers."}', 5000, false),
  ('mallige-flowers', 'loose-flowers', 'loose-roses-250g', '{"en": "Loose roses, 250 g"}',
    '{"en": "For pooja and decoration."}', 8000, true),
  ('mallige-flowers', 'bouquets', 'red-roses-12', '{"en": "Red rose bouquet (12 stems)"}',
    '{"en": "Wrapped with a ribbon."}', 60000, true),
  ('mallige-flowers', 'bouquets', 'mixed-seasonal', '{"en": "Mixed seasonal bouquet"}',
    '{"en": "Whatever is freshest today."}', 85000, true),
  ('mallige-flowers', 'garlands', 'marigold-garland-1m', '{"en": "Marigold garland, 1 metre"}',
    '{"en": "Orange and yellow marigolds."}', 15000, true),
  ('mallige-flowers', 'garlands', 'rose-garland', '{"en": "Rose garland"}',
    '{"en": "Full rose garland for weddings and functions. Order a day ahead."}', 45000, true)
) as v (shop_slug, category_slug, slug, name, description, price_paise, in_stock)
join public.shops s on s.slug = v.shop_slug
join public.categories c on c.shop_id = s.id and c.slug = v.category_slug
on conflict (shop_id, slug) do nothing;
