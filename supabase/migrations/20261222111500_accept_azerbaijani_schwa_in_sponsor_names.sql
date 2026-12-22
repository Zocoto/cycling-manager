begin;
set local statement_timeout = '5s';
set local lock_timeout = '650ms';

-- The existing range already includes the capital Ə (U+018F).
CREATE OR REPLACE FUNCTION public.uses_roman_alphabet_name(p_value text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  select case
    when p_value is null then true
    else coalesce(
      bool_and(
        codepoint between 32 and 126
        or codepoint between 160 and 591
        or codepoint = 601 -- U+0259 Latin small letter schwa, as in Xəzər
        or codepoint between 768 and 879
        or codepoint between 7680 and 7935
        or codepoint between 8192 and 8303
        or codepoint between 8352 and 8399
      ),
      true
    )
  end
  from (
    select ascii(substr(p_value, character_index, 1)) as codepoint
    from generate_series(1, char_length(coalesce(p_value, ''))) as character(character_index)
  ) as characters;
$function$;

commit;
