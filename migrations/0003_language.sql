-- The language each user chose for the app: 'en', 'ru' or 'uz'. Null until they choose.
alter table users add column language text;
