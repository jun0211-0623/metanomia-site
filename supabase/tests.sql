-- Used only by tests/run.mjs: removes the rows the tests create. Test data is
-- marked by event ids starting with "test-" and Resend test addresses
-- (delivered+test...@resend.dev), so real events and customers are never touched.
create or replace function public.test_cleanup()
returns json language plpgsql security definer set search_path = public as $$
declare r int; e int; q int;
begin
  delete from registrations where event_id like 'test-%'; get diagnostics r = row_count;
  delete from events where id like 'test-%'; get diagnostics e = row_count;
  delete from inquiries where email like 'delivered+test%@resend.dev'; get diagnostics q = row_count;
  return json_build_object('registrations', r, 'events', e, 'inquiries', q);
end $$;
revoke all on function public.test_cleanup() from public, anon, authenticated;
grant execute on function public.test_cleanup() to service_role;
