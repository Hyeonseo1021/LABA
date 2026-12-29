-- 원본은 Edge Function만 읽는다. Storage의 인증 URL은 열람 철회 후에도
-- 같은 세션에 캐시된 파일을 반환할 수 있다. remove()에는 SELECT와 DELETE가 모두 필요하다.
alter policy archive_download on storage.objects to authenticated
  using (bucket_id = 'archive'
    and storage.allow_only_operation('storage.object.delete_many')
    and private.archive_removable(name));

-- 로그인한 호출자의 기존 연구실·자료 RLS를 적용한다. 등록자도 휴지통에서는 다운로드할 수 없다.
-- Storage의 관리자 클라이언트에 전달할 경로는 등록된 원본과 일치해야 한다.
create function public.archive_download_key(target_lab uuid, item uuid, file_version int) returns text
language sql stable security invoker set search_path = '' as $$
  select v.storage_key
    from public.archive_items i
    join public.item_versions v on v.lab_id = i.lab_id and v.item_id = i.id
   where i.lab_id = target_lab and i.id = item and i.source = 'upload'
     and i.deleted_at is null and not i.purging and v.number = file_version
     and v.storage_key = i.lab_id::text || '/' || i.owner_id::text || '/' || i.id::text
$$;
revoke all on function public.archive_download_key(uuid, uuid, int) from public, anon;
grant execute on function public.archive_download_key(uuid, uuid, int) to authenticated;
