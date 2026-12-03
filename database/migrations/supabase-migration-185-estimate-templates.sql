-- Run in Supabase SQL Editor after migration 184. Safe to re-run.
--
-- Assemblies grow into job type kits. A kit can prefill scope, terms, a
-- relative timeline, payment terms, a recommendation sentence, Choices,
-- Options and general conditions. Existing kitchen and bath assemblies stay.
-- The starter kits at the bottom contain no prices. Edit or switch them off
-- under Estimating, Assemblies.
-- Rollback: database/rollbacks/rollback-185-estimate-templates.sql

-- Categories are now managed by the app, and a tier is optional.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'assembly_templates'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ~ '(category|tier)'
  loop
    execute format('alter table assembly_templates drop constraint %I', c.conname);
  end loop;
end $$;
alter table assembly_templates alter column tier drop not null;
alter table assembly_templates drop constraint if exists assembly_templates_tier_values;
alter table assembly_templates add constraint assembly_templates_tier_values
  check (tier is null or tier in ('low', 'medium', 'high'));

alter table assembly_templates add column if not exists terms jsonb;
alter table assembly_templates add column if not exists timeline jsonb;
alter table assembly_templates add column if not exists payment_terms jsonb;
alter table assembly_templates add column if not exists recommendation_snippet text;
alter table assembly_templates add column if not exists general_conditions jsonb;
alter table assembly_templates add column if not exists choice_pack jsonb;
alter table assembly_templates add column if not exists option_pack jsonb;
alter table assembly_templates add column if not exists is_starter boolean not null default false;

alter table assembly_template_items add column if not exists detail text;
alter table assembly_template_items add column if not exists note text;
alter table assembly_template_items add column if not exists change_type text;
alter table assembly_template_items add column if not exists duration_days numeric;
alter table assembly_template_items add column if not exists swatch_label text;

-- ─── Starter kits ──────────────────────────────────────────────────────
do $kit$
declare kit_id uuid;
begin
  if not exists (select 1 from assembly_templates where is_starter and label = 'Kitchen remodel (single scope)') then
    insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, payment_terms, recommendation_snippet, general_conditions, choice_pack, option_pack)
    values ('kitchen', null, 'Kitchen remodel (single scope)', 'One scope, one price.', 100, true,
      '[{"label":"Week 1","detail":"Demolition and rough work","duration_days":5},{"label":"Weeks 2 to 3","detail":"Cabinets, then countertop template","duration_days":10},{"label":"Week 4","detail":"Countertops, backsplash and plumbing","duration_days":5},{"label":"Week 5","detail":"Flooring, paint and final walkthrough","duration_days":5}]'::jsonb,
      '{"kind":"progress","schedule":[{"label":"Deposit due at approval","percent":50},{"label":"Due at midpoint","percent":40},{"label":"Due at completion","percent":10}]}'::jsonb,
      null,
      null,
      null,
      null)
    returning id into kit_id;
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 0, 'Demolition and haul off', 'Remove existing cabinets, countertops, backsplash and flooring in the work area, and dispose of debris.', 'Protect adjoining rooms.', null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 1, 'Cabinets', 'Supply and install new cabinets with hardware.', 'Finish selected before ordering.', null, 'Cabinet finish');
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 2, 'Countertops', 'Template, fabricate and install new countertops.', 'Templating follows cabinet installation.', null, 'Countertop');
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 3, 'Backsplash', 'Install tile backsplash with grout and sealant.', null, null, 'Backsplash tile');
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 4, 'Plumbing and fixtures', 'Disconnect and reconnect sink, faucet and appliances served by water.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 5, 'Electrical and lighting', 'Update outlets and lighting in the work area.', 'Code upgrades confirmed on site.', 'lighting', null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 6, 'Flooring', 'Install new flooring in the kitchen.', null, null, 'Flooring');
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 7, 'Paint and close out', 'Paint, punch list and final cleaning.', null, null, null);
  end if;
end $kit$;

do $kit$
declare kit_id uuid;
begin
  if not exists (select 1 from assembly_templates where is_starter and label = 'Aging in place bathroom (Choices A, B, C)') then
    insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, payment_terms, recommendation_snippet, general_conditions, choice_pack, option_pack)
    values ('aging_in_place_bath', null, 'Aging in place bathroom (Choices A, B, C)', 'Three Choices from a full remodel to a safety refresh.', 101, true,
      '[{"label":"Week 1","detail":"Protection, demolition and rough work","duration_days":5},{"label":"Weeks 2 to 3","detail":"Waterproofing, tile and flooring","duration_days":10},{"label":"Final week","detail":"Fixtures, grab bars, paint and walkthrough","duration_days":3}]'::jsonb,
      '{"kind":"progress","schedule":[{"label":"Deposit due at approval","percent":50},{"label":"Due at midpoint","percent":25},{"label":"Due at completion","percent":25}]}'::jsonb,
      '{client_first_name}, we recommend Choice A. The curbless shower, blocking for grab bars and wider doorway make this bathroom safer to use now and for years to come.',
      null,
      '[{"label":"Choice A: Full aging in place remodel","description":"Zero threshold shower, wider doorway and new vanity.","recommended":true,"duration_days":15,"scope_items":[{"text":"Selective demolition and haul off","detail":"Remove the existing tub or shower, toilet, vanity and flooring, and dispose of debris.","note":"Protect adjoining rooms during demolition.","compare_key":"demo"},{"text":"Curbless walk in shower","detail":"Zero threshold shower with linear drain, full waterproofing and tiled walls.","note":"Floor slope and drain location confirmed on site.","change_type":"curbless_shower","compare_key":"shower","swatch_label":"Shower tile"},{"text":"Shower fittings and safety","detail":"Built in bench, niches, handheld showerhead and grab bars with blocking.","note":"Bar locations set with the client before install.","change_type":"grab_bars","compare_key":"safety"},{"text":"Comfort height toilet","detail":"Remove the existing toilet and install a comfort height toilet at the existing rough in.","note":"Standard white finish.","change_type":"comfort_toilet","compare_key":"toilet"},{"text":"Doorway and transitions","detail":"Widen the doorway where structure allows, and install low profile flooring transitions.","note":"Framing conditions verified during demolition.","change_type":"wide_door","compare_key":"door"},{"text":"Vanity and lever faucet","detail":"New comfort height vanity, top and lever style faucet, installed.","note":"Selected from the standard line.","change_type":"lever_hardware","compare_key":"vanity","swatch_label":"Vanity finish"},{"text":"Slip resistant flooring","detail":"Slip resistant flooring throughout the bathroom, including underlayment.","note":"Suitable for wet areas.","change_type":"slip_floor","compare_key":"flooring","swatch_label":"Floor tile"},{"text":"Lighting, exhaust, paint and close out","detail":"LED lighting, exhaust fan upgrade, paint, punch list and final cleaning.","note":"Existing switch locations unless noted.","change_type":"lighting","compare_key":"closeout"}]},{"label":"Choice B: Low threshold shower conversion","description":"Replace the tub with a low threshold shower and update the vanity.","duration_days":10,"scope_items":[{"text":"Tub removal and conversion","detail":"Remove the existing bathtub and convert the alcove to a low threshold walk in shower.","note":"Existing doorway width is kept.","change_type":"tub_to_shower","compare_key":"demo"},{"text":"Shower pan, walls and waterproofing","detail":"New shower pan or tiled base with a low curb, waterproofing, and tiled or panel walls.","note":"Finish selected from the standard line.","change_type":"low_threshold_shower","compare_key":"shower","swatch_label":"Wall finish"},{"text":"Shower fittings and safety","detail":"Handheld showerhead, grab bars with blocking, and a built in or fold down bench.","note":"Bar locations set with the client before install.","change_type":"grab_bars","compare_key":"safety"},{"text":"Comfort height toilet","detail":"Remove the existing toilet and install a comfort height toilet at the existing rough in.","note":"Standard white finish.","change_type":"comfort_toilet","compare_key":"toilet"},{"text":"Vanity and lever faucet","detail":"New vanity, top and lever style faucet, installed.","note":"Selected from the standard line.","change_type":"lever_hardware","compare_key":"vanity","swatch_label":"Vanity finish"},{"text":"Slip resistant flooring","detail":"Slip resistant flooring throughout the bathroom, including underlayment.","note":"Suitable for wet areas.","change_type":"slip_floor","compare_key":"flooring","swatch_label":"Floor tile"},{"text":"Paint, lighting refresh and close out","detail":"Paint, lighting refresh, punch list and final cleaning.","note":"Existing fixture locations unless noted.","change_type":"lighting","compare_key":"closeout"}]},{"label":"Choice C: Safety refresh","description":"A focused safety update that keeps the current layout.","duration_days":5,"scope_items":[{"text":"Grab bars and handheld showerhead","detail":"Grab bars with blocking and a handheld showerhead.","note":"Bar locations set with the client before install.","change_type":"grab_bars","compare_key":"safety"},{"text":"Shower seat","detail":"Add a shower seat.","change_type":"shower_seat","compare_key":"seat"},{"text":"Comfort height toilet","detail":"Install a comfort height toilet at the existing rough in.","note":"Standard white finish.","change_type":"comfort_toilet","compare_key":"toilet"},{"text":"Lever hardware","detail":"Replace faucet and door hardware with lever style hardware.","change_type":"lever_hardware","compare_key":"vanity"},{"text":"Slip resistant flooring","detail":"Slip resistant flooring throughout the bathroom, including underlayment.","note":"Suitable for wet areas.","change_type":"slip_floor","compare_key":"flooring","swatch_label":"Floor tile"},{"text":"Lighting, paint and close out","detail":"Lighting refresh, touch up paint and final cleaning.","change_type":"lighting","compare_key":"closeout"}]}]'::jsonb,
      null)
    returning id into kit_id;
  end if;
end $kit$;

do $kit$
declare kit_id uuid;
begin
  if not exists (select 1 from assembly_templates where is_starter and label = 'Tub to shower conversion') then
    insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, payment_terms, recommendation_snippet, general_conditions, choice_pack, option_pack)
    values ('tub_to_shower', null, 'Tub to shower conversion', 'Single scope conversion.', 102, true,
      '[{"label":"Days 1 to 2","detail":"Demolition and plumbing","duration_days":2},{"label":"Days 3 to 6","detail":"Waterproofing and walls","duration_days":4},{"label":"Day 7","detail":"Fixtures and walkthrough","duration_days":1}]'::jsonb,
      '{"kind":"progress","schedule":[{"label":"Deposit due at approval","percent":50},{"label":"Due at midpoint","percent":25},{"label":"Due at completion","percent":25}]}'::jsonb,
      null,
      null,
      null,
      null)
    returning id into kit_id;
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 0, 'Tub removal', 'Remove the existing bathtub and surround, and dispose of debris.', 'Protect adjoining rooms.', 'tub_to_shower', null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 1, 'Shower pan, walls and waterproofing', 'New low threshold base, waterproofing, and tiled or panel walls.', null, 'low_threshold_shower', 'Wall finish');
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 2, 'Valve and drain', 'Update the shower valve and drain.', 'Condition of existing plumbing confirmed on site.', null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 3, 'Grab bars and handheld showerhead', 'Grab bars with blocking and a handheld showerhead.', null, 'grab_bars', null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 4, 'Paint and close out', 'Patch, paint, punch list and final cleaning.', null, null, null);
  end if;
end $kit$;

do $kit$
declare kit_id uuid;
begin
  if not exists (select 1 from assembly_templates where is_starter and label = 'Accessibility updates') then
    insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, payment_terms, recommendation_snippet, general_conditions, choice_pack, option_pack)
    values ('accessibility', null, 'Accessibility updates', 'Grab bars, door widening and related changes.', 103, true,
      '[{"label":"Week 1","detail":"All work and walkthrough","duration_days":5}]'::jsonb,
      '{"kind":"progress","schedule":[{"label":"Deposit due at approval","percent":50},{"label":"Due at midpoint","percent":25},{"label":"Due at completion","percent":25}]}'::jsonb,
      null,
      null,
      null,
      null)
    returning id into kit_id;
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 0, 'Grab bars with blocking', 'Install grab bars with solid blocking at agreed locations.', 'Locations set with the client.', 'grab_bars', null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 1, '36 inch doorway', 'Widen the doorway and install a 36 inch door.', 'Framing conditions verified during demolition.', 'wide_door', null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 2, 'Comfort height toilet', 'Remove the existing toilet and install a comfort height toilet.', null, 'comfort_toilet', null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 3, 'Lever hardware', 'Replace knobs and faucet handles with lever style hardware.', null, 'lever_hardware', null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 4, 'Lighting', 'Add brighter lighting along the walking path.', null, 'lighting', null);
  end if;
end $kit$;

do $kit$
declare kit_id uuid;
begin
  if not exists (select 1 from assembly_templates where is_starter and label = 'Multi bath (Options with general conditions)') then
    insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, payment_terms, recommendation_snippet, general_conditions, choice_pack, option_pack)
    values ('bath', null, 'Multi bath (Options with general conditions)', 'Each bathroom is its own Option. General conditions charged once.', 104, true,
      '[{"label":"Week 1","detail":"Setup, protection and demolition","duration_days":5},{"label":"Following weeks","detail":"One bathroom at a time","duration_days":15},{"label":"Final week","detail":"Punch list and walkthrough","duration_days":3}]'::jsonb,
      '{"kind":"progress","schedule":[{"label":"Deposit due at approval","percent":50},{"label":"Due at midpoint","percent":25},{"label":"Due at completion","percent":25}]}'::jsonb,
      null,
      '{"label":"General conditions","description":"Charged once for the whole project.","scope_items":[{"text":"Mobilization and project setup","detail":"Delivery of materials and equipment, and site setup."},{"text":"Protection of the home","detail":"Floor, wall and dust protection for areas outside the work."},{"text":"Dumpster and debris hauling","detail":"Container, hauling and disposal."},{"text":"Supervision and coordination","detail":"Scheduling, site visits and final walkthrough."}]}'::jsonb,
      null,
      '[{"label":"Primary bathroom","description":"Full remodel of the primary bathroom.","duration_days":15,"scope_items":[{"text":"Demolition and haul off","detail":"Remove existing fixtures and finishes."},{"text":"Shower and waterproofing","detail":"New shower with waterproofing and tile.","swatch_label":"Shower tile"},{"text":"Vanity, toilet and fixtures","detail":"Supply and install new vanity, toilet and fixtures.","swatch_label":"Vanity finish"},{"text":"Flooring, paint and close out","detail":"New flooring, paint and final cleaning.","swatch_label":"Floor tile"}]},{"label":"Hall bathroom","description":"Remodel of the hall bathroom.","duration_days":10,"scope_items":[{"text":"Demolition and haul off","detail":"Remove existing fixtures and finishes."},{"text":"Tub or shower and surround","detail":"New tub or shower with surround.","swatch_label":"Wall finish"},{"text":"Vanity, toilet and fixtures","detail":"Supply and install new vanity, toilet and fixtures."},{"text":"Flooring, paint and close out","detail":"New flooring, paint and final cleaning."}]},{"label":"Basement half bathroom","description":"Update of the basement half bathroom.","duration_days":5,"scope_items":[{"text":"Fixtures","detail":"Replace vanity, toilet and faucet."},{"text":"Flooring and paint","detail":"New flooring and paint."}]}]'::jsonb)
    returning id into kit_id;
  end if;
end $kit$;

do $kit$
declare kit_id uuid;
begin
  if not exists (select 1 from assembly_templates where is_starter and label = 'Basement finish') then
    insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, payment_terms, recommendation_snippet, general_conditions, choice_pack, option_pack)
    values ('basement', null, 'Basement finish', 'Single scope.', 105, true,
      '[{"label":"Weeks 1 to 2","detail":"Framing and rough work","duration_days":10},{"label":"Weeks 3 to 4","detail":"Drywall and finishes","duration_days":10},{"label":"Week 5","detail":"Trim, paint and walkthrough","duration_days":5}]'::jsonb,
      '{"kind":"progress","schedule":[{"label":"Deposit due at approval","percent":50},{"label":"Due at midpoint","percent":40},{"label":"Due at completion","percent":10}]}'::jsonb,
      null,
      null,
      null,
      null)
    returning id into kit_id;
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 0, 'Layout and framing', 'Frame walls and soffits to the agreed layout.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 1, 'Electrical and lighting', 'Outlets, switches and lighting.', null, 'lighting', null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 2, 'Insulation and drywall', 'Insulate, hang, tape and finish drywall.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 3, 'Flooring', 'Install new flooring.', null, null, 'Flooring');
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 4, 'Doors, trim and paint', 'Install doors and trim, then paint.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 5, 'Close out', 'Punch list and final cleaning.', null, null, null);
  end if;
end $kit$;

do $kit$
declare kit_id uuid;
begin
  if not exists (select 1 from assembly_templates where is_starter and label = 'Unit turn') then
    insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, payment_terms, recommendation_snippet, general_conditions, choice_pack, option_pack)
    values ('unit_turn', null, 'Unit turn', 'Make ready for the next occupant.', 106, true,
      '[{"label":"Week 1","detail":"All work","duration_days":5}]'::jsonb,
      '{"kind":"net_days","net_days":30}'::jsonb,
      null,
      null,
      null,
      null)
    returning id into kit_id;
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 0, 'Clean out and haul off', 'Remove debris and abandoned items.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 1, 'Drywall repair and paint', 'Patch walls and repaint.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 2, 'Flooring', 'Repair or replace flooring.', null, null, 'Flooring');
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 3, 'Fixtures and hardware', 'Replace damaged fixtures and hardware.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 4, 'Final clean', 'Clean and ready for occupancy.', null, null, null);
  end if;
end $kit$;

do $kit$
declare kit_id uuid;
begin
  if not exists (select 1 from assembly_templates where is_starter and label = 'Commercial tenant finish (base bid and Options)') then
    insert into assembly_templates (category, tier, label, description, sort_order, is_starter, timeline, payment_terms, recommendation_snippet, general_conditions, choice_pack, option_pack)
    values ('commercial_ti', null, 'Commercial tenant finish (base bid and Options)', 'Base bid plus add on Options.', 107, true,
      '[{"label":"Week 1","detail":"Demolition and framing","duration_days":5},{"label":"Weeks 2 to 3","detail":"Drywall, doors and paint","duration_days":10},{"label":"Week 4","detail":"Closeout","duration_days":3}]'::jsonb,
      '{"kind":"net_days","net_days":30}'::jsonb,
      null,
      '{"label":"General conditions","description":"Charged once for the whole project.","scope_items":[{"text":"Mobilization and project setup","detail":"Delivery of materials and equipment, and site setup."},{"text":"Protection of the home","detail":"Floor, wall and dust protection for areas outside the work."},{"text":"Dumpster and debris hauling","detail":"Container, hauling and disposal."},{"text":"Supervision and coordination","detail":"Scheduling, site visits and final walkthrough."}]}'::jsonb,
      null,
      '[{"label":"Flooring upgrade","description":"","scope_items":[{"text":"Flooring","detail":"Supply and install upgraded flooring.","swatch_label":"Flooring"}]},{"label":"Ceiling and lighting","description":"","scope_items":[{"text":"Ceiling grid and tile","detail":"Install acoustic ceiling."},{"text":"Lighting","detail":"Install new light fixtures.","change_type":"lighting"}]}]'::jsonb)
    returning id into kit_id;
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 0, 'Demolition', 'Selective demolition and disposal.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 1, 'Framing and drywall', 'New partitions, drywall and finish.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 2, 'Doors and hardware', 'Install doors, frames and hardware.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 3, 'Paint', 'Paint walls, doors and frames.', null, null, null);
    insert into assembly_template_items (template_id, sort_order, text, detail, note, change_type, swatch_label)
    values (kit_id, 4, 'Final clean and closeout', 'Punch list and final cleaning.', null, null, null);
  end if;
end $kit$;
