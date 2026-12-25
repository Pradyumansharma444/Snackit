-- Run as table owner on snacitdata, database postgres. Grants only, no row changes.
GRANT USAGE ON SCHEMA public TO "snackit-runtime@snacit-fccf8.iam";
GRANT SELECT, INSERT, UPDATE ON
  public.users, public.customer_profiles, public.vendors, public.vendor_documents,
  public.reviews, public.complaints TO "snackit-runtime@snacit-fccf8.iam";
GRANT SELECT, INSERT ON
  public.review_audit_history, public.vendor_engagement_events,
  public.verified_visits, public.website_reviews TO "snackit-runtime@snacit-fccf8.iam";
GRANT SELECT, INSERT, DELETE ON public.saved_favourites TO "snackit-runtime@snacit-fccf8.iam";
GRANT SELECT, INSERT, UPDATE, DELETE ON public.menu_items TO "snackit-runtime@snacit-fccf8.iam";
GRANT USAGE ON SEQUENCE
  public.users_id_seq, public.customer_profiles_id_seq, public.vendors_id_seq,
  public.vendor_documents_id_seq, public.reviews_id_seq, public.complaints_id_seq,
  public.review_audit_history_id_seq, public.vendor_engagement_events_id_seq,
  public.verified_visits_id_seq, public.website_reviews_id_seq,
  public.saved_favourites_id_seq, public.menu_items_id_seq TO "snackit-runtime@snacit-fccf8.iam";
