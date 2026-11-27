-- LOCAL SAMPLE DATA for the test harness only. Never run against production. Everything here is invented for review:
-- a sample client organization, three projects in different states, milestones, an invoice, a payment, a conversation,
-- a support request, public services/categories, one portfolio item and one testimonial the sample client "consented" to.
-- Needs three signed-up users: client@t.test, team@t.test, owner@t.test (see _handoff/test-harness).
set session_replication_role = replica;
do $$
declare c uuid; t uuid; o uuid; org uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  p1 uuid := 'bbbbbbbb-0000-4000-8000-000000000001'; p2 uuid := 'bbbbbbbb-0000-4000-8000-000000000002'; p3 uuid := 'bbbbbbbb-0000-4000-8000-000000000003';
  m1 uuid := 'cccccccc-0000-4000-8000-000000000001'; m2 uuid := 'cccccccc-0000-4000-8000-000000000002'; m3 uuid := 'cccccccc-0000-4000-8000-000000000003';
  i1 uuid := 'dddddddd-0000-4000-8000-000000000001'; i2 uuid := 'dddddddd-0000-4000-8000-000000000002'; pay1 uuid := 'eeeeeeee-0000-4000-8000-000000000001';
  conv uuid := 'ffffffff-0000-4000-8000-000000000001'; q1 uuid := '99999999-0000-4000-8000-000000000001'; qv1 uuid := '99999999-0000-4000-8000-000000000011';
begin
  select id into c from auth.users where email='client@t.test'; select id into t from auth.users where email='team@t.test'; select id into o from auth.users where email='owner@t.test';
  insert into organizations(id,name,kind,country,preferred_currency) values (org,'Sample Client Co','client','ET','USD') on conflict do nothing;
  insert into organization_members(organization_id,user_id,org_role) values (org,c,'org_admin') on conflict do nothing;
  update profiles set full_name='Selam Tesfaye' where id=c; update profiles set full_name='Daniel Bekele' where id=t; update profiles set full_name='Owner Account' where id=o;
  insert into projects(id,organization_id,title,description,status,commercial_model,delivery_model,created_at) values
   (p1,org,'Customer portal','A portal where customers track orders and open support tickets.','in_progress','fixed_project','build_and_handoff', now()-interval '34 days'),
   (p2,org,'Marketing site refresh','New landing pages and a faster blog.','quote_sent','custom_quote','build_and_handoff', now()-interval '5 days'),
   (p3,org,'Inventory app','Stock counts for two warehouses.','completed','fixed_project','build_and_manage', now()-interval '120 days') on conflict do nothing;
  insert into project_members(project_id,user_id,role_on_project) values (p1,t,'lead'),(p3,t,'lead') on conflict do nothing;
  insert into milestones(id,project_id,title,amount,sequence,status,client_response,delivered_at) values
   (m1,p1,'Brief and scope agreed',500,1,'approved','approved', now()-interval '28 days'),
   (m2,p1,'Design review',800,2,'milestone_review','pending', now()-interval '2 days'),
   (m3,p1,'First release',700,3,'pending','pending', null) on conflict do nothing;
  insert into quotes(id,project_id,status) values (q1,p1,'accepted') on conflict do nothing;
  insert into quote_versions(id,quote_id,version_number,deposit_percent,subtotal,total,currency,created_by,sent_at,accepted_at) values (qv1,q1,1,25,2000,2000,'USD',t, now()-interval '33 days', now()-interval '32 days') on conflict do nothing;
  insert into quote_items(quote_version_id,description,amount,sort_order) values (qv1,'Discovery and scope',500,1),(qv1,'Design and review',800,2),(qv1,'First release',700,3);
  insert into contracts(project_id,status) values (p1,'accepted');
  insert into invoices(id,project_id,milestone_id,amount,currency,status,issued_at,due_at) values
   (i1,p1,m1,500,'USD','paid', now()-interval '30 days', now()-interval '23 days'),
   (i2,p1,m2,800,'USD','issued', now()-interval '2 days', now()+interval '5 days') on conflict do nothing;
  insert into payments(id,organization_id,amount,currency,method,status,submitted_by,submitted_at,verified_at,verified_by) values (pay1,org,500,'USD','telebirr','verified',c, now()-interval '27 days', now()-interval '26 days', t) on conflict do nothing;
  insert into payment_allocations(payment_id,invoice_id,milestone_id,amount) values (pay1,i1,m1,500);
  insert into project_tasks(project_id,title,assignee_id,status,due_date) values (p1,'Prepare design files for review',t,'in_progress', current_date+2),(p1,'Set up staging environment',t,'todo', current_date+6),(p1,'Write release notes',null,'todo', current_date+12);
  insert into conversations(id,type,project_id) values (conv,'project',p1) on conflict do nothing;
  insert into conversation_members(conversation_id,user_id) values (conv,c),(conv,t) on conflict do nothing;
  insert into messages(conversation_id,sender_id,client_message_id,body,created_at) values
   (conv,t,'seed-1','Hi Selam, the design files for milestone 2 are ready for you to look at.', now()-interval '2 days'),
   (conv,c,'seed-2','Thanks Daniel, I will go through them tonight.', now()-interval '1 day 20 hours'),
   (conv,t,'seed-3','Great. Tell me if anything should change before we start the build.', now()-interval '1 day 18 hours');
  insert into support_requests(organization_id,project_id,created_by,category,subject,body,status) values (org,p1,c,'payment','Which account should I send the next payment to?','I have the invoice but want to confirm the Telebirr number before I send it.','open');
  insert into service_categories(id,name,slug,description,sort_order) values
   ('11111111-0000-4000-8000-000000000001','Web Development','web-development','Business websites, web apps, dashboards and custom platforms.',1),
   ('11111111-0000-4000-8000-000000000002','AI Integration','ai-integration','Adding AI to software you already run, with a person checking the results.',2),
   ('11111111-0000-4000-8000-000000000003','Automation','automation','Taking repeated manual work off your team''s plate.',3),
   ('11111111-0000-4000-8000-000000000004','UI/UX','ui-ux','Interfaces that people find their way around without help.',4) on conflict do nothing;
  insert into services(category_id,name,slug,description,status) values
   ('11111111-0000-4000-8000-000000000001','Business websites','business-websites','Fast, readable sites for a company or a product.','available'),
   ('11111111-0000-4000-8000-000000000001','Web applications','web-applications','Dashboards, portals and internal tools.','available'),
   ('11111111-0000-4000-8000-000000000002','AI features','ai-features','Search, summaries and assistants inside your software.','company_capability'),
   ('11111111-0000-4000-8000-000000000003','Workflow automation','workflow-automation','Hand-offs and reports that run by themselves.','available'),
   ('11111111-0000-4000-8000-000000000004','Interface design','interface-design','Flows, screens and a design system.','coming_soon') on conflict do nothing;
  insert into portfolio_projects(title,slug,summary,description,visibility) values ('Inventory app (sample)','inventory-app-sample','Stock counts for two warehouses.','A sample entry for design review.','public') on conflict do nothing;
  insert into testimonials(organization_id,project_id,quote,original_quote,author_name,author_title,client_consent_given,visibility) values (org,p3,'They kept us informed without us having to ask.','They kept us informed without us having to ask.','Selam Tesfaye','Operations lead',true,'public');
  insert into notifications(user_id,notification_event_id,title,body,link)
   select c, gen_random_uuid(), 'Milestone ready for your review','Design review is waiting for your decision.','/dashboard/projects/'||p1||'/milestones' where exists (select 1 from information_schema.tables where table_name='notifications');
end $$;
set session_replication_role = origin;
