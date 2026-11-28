use muse_core::{BrowserEvent, QuotaObservation, QuotaState, Workspace};
use muse_core::{ExtraQuotaObservation, ExtraQuotaState};
use std::path::Path;

fn workspace_with_account() -> Workspace {
    let mut workspace = Workspace::new();
    workspace.ensure_account();
    workspace
}

#[test]
fn a_new_workspace_gets_one_default_account_and_keeps_it() {
    let mut workspace = Workspace::new();
    assert!(workspace.account().is_none());
    let id = workspace.ensure_account();
    assert_eq!(workspace.ensure_account(), id);
    let account = workspace.account().unwrap();
    assert_eq!(account.name, "Muse");
    assert_eq!(account.tabs.len(), 1);
    assert_eq!(account.active_tab().unwrap().url, "https://muse.ai/");
    assert!(
        account
            .profile_dir(Path::new("profiles"))
            .ends_with(id.to_string())
    );
}

#[test]
fn delayed_page_events_cannot_update_an_old_generation() {
    let mut workspace = workspace_with_account();
    let identity = workspace.active_browser_identity().unwrap();
    assert!(workspace.apply_browser_event(identity, BrowserEvent::Title("A page".into())));
    assert_eq!(
        workspace.account().unwrap().active_tab().unwrap().title,
        "A page"
    );
    workspace.restart_tab(identity.tab_id).unwrap();
    assert!(!workspace.apply_browser_event(identity, BrowserEvent::Title("Old generation".into())));
    let mut foreign = workspace.active_browser_identity().unwrap();
    foreign.account_id = uuid::Uuid::new_v4();
    assert!(!workspace.apply_browser_event(foreign, BrowserEvent::Title("Other".into())));
}

#[test]
fn remaining_quota_does_not_treat_unknown_as_zero() {
    assert_eq!(QuotaState::Unknown.remaining_ratio(), None);
    let quota = QuotaObservation::new(25.0, 100.0, "uses", 1000, None).unwrap();
    assert_eq!(QuotaState::Known(quota).remaining_ratio(), Some(0.75));
    let exhausted = QuotaObservation::new(100.0, 100.0, "uses", 1000, None).unwrap();
    assert_eq!(QuotaState::Known(exhausted).remaining_ratio(), Some(0.0));
}

#[test]
fn percentage_quota_reports_remaining_percent_and_newest_observation_wins() {
    let mut workspace = workspace_with_account();
    let identity = workspace.active_browser_identity().unwrap();
    let newer = QuotaObservation::new(28., 100., "%", 2000, Some(9000)).unwrap();
    let older = QuotaObservation::new(10., 100., "%", 1000, None).unwrap();
    assert!(workspace.apply_quota(identity, "https://www.muse.ai/", newer));
    assert!(!workspace.apply_quota(identity, "https://muse.ai/", older));
    assert_eq!(workspace.account().unwrap().quota.label(), "72% left");
    assert!(!workspace.apply_quota(
        identity,
        "https://user@muse.ai/",
        QuotaObservation::new(1., 100., "%", 3000, None).unwrap()
    ));
}

#[test]
fn quota_expires_at_reset_or_after_five_minutes_and_future_samples_are_rejected() {
    let fresh = QuotaState::Known(QuotaObservation::new(28., 100., "%", 1000, Some(9000)).unwrap());
    assert_eq!(fresh.clone().at_time(5000).remaining_ratio(), Some(0.72));
    assert!(matches!(fresh.at_time(9000), QuotaState::Stale(_)));
    let old = QuotaState::Known(QuotaObservation::new(28., 100., "%", 1000, None).unwrap());
    assert!(matches!(old.at_time(301001), QuotaState::Stale(_)));
    let future = QuotaState::Known(QuotaObservation::new(28., 100., "%", 90000, None).unwrap());
    assert!(future.at_time(1000).remaining_ratio().is_none());
}

#[test]
fn quota_status_updates_cannot_bypass_validation_or_replace_newer_usage() {
    let mut workspace = workspace_with_account();
    let identity = workspace.active_browser_identity().unwrap();
    let observation = QuotaObservation::new(30., 100., "%", 5000, None).unwrap();
    workspace.apply_quota(identity, "https://muse.ai/", observation.clone());
    assert!(!workspace.apply_quota_status(
        identity,
        "https://muse.ai/",
        QuotaState::Known(observation)
    ));
    assert!(!workspace.apply_quota_status(
        identity,
        "https://muse.ai/",
        QuotaState::Unlimited { observed_at: 1000 }
    ));
    assert_eq!(
        workspace.account().unwrap().quota.remaining_ratio(),
        Some(0.7)
    );
    assert!(!workspace.apply_quota_status(
        identity,
        "https://muse.ai.evil.test/",
        QuotaState::LoggedOut
    ));
    assert!(workspace.apply_quota_status(identity, "https://muse.ai/", QuotaState::LoggedOut));
    assert!(
        workspace
            .account()
            .unwrap()
            .quota
            .remaining_ratio()
            .is_none()
    );
}

#[test]
fn extra_pool_observations_are_ordered_and_cleared_on_logout() {
    let mut workspace = workspace_with_account();
    let identity = workspace.active_browser_identity().unwrap();
    let observation =
        ExtraQuotaObservation::new(Some(600.), Some(1000.), Some("600 credits left"), 5000)
            .unwrap();
    assert!(!workspace.apply_extra_quota(
        identity,
        "https://muse.ai.evil.test/",
        observation.clone()
    ));
    assert!(workspace.apply_extra_quota(identity, "https://muse.ai/", observation));
    assert_eq!(
        workspace.account().unwrap().extra_quota.label(),
        "600 credits left"
    );
    assert!(!workspace.apply_extra_quota(
        identity,
        "https://muse.ai/",
        ExtraQuotaObservation::new(Some(700.), None, None, 4000).unwrap()
    ));
    workspace.apply_quota(
        identity,
        "https://muse.ai/",
        QuotaObservation::new(30., 100., "%", 6000, None).unwrap(),
    );
    assert!(!workspace.apply_extra_quota(
        identity,
        "https://muse.ai/",
        ExtraQuotaObservation::new(Some(700.), None, None, 5500).unwrap()
    ));
    assert!(workspace.apply_quota_status(identity, "https://muse.ai/", QuotaState::LoggedOut));
    assert!(matches!(
        workspace.account().unwrap().extra_quota,
        ExtraQuotaState::Unknown
    ));
    assert!(!workspace.apply_extra_quota(
        identity,
        "https://muse.ai/",
        ExtraQuotaObservation::new(Some(600.), None, None, 5000).unwrap()
    ));
    assert!(!workspace.to_json().unwrap().contains("600 credits"));
}

#[test]
fn malformed_quota_is_rejected_instead_of_becoming_a_progress_ring() {
    for (used, limit) in [
        (f64::NAN, 100.0),
        (1.0, 0.0),
        (-1.0, 100.0),
        (101.0, 100.0),
        (1.0, f64::INFINITY),
    ] {
        assert!(QuotaObservation::new(used, limit, "uses", 1000, None).is_err());
    }
}

#[test]
fn metadata_roundtrip_preserves_the_account_and_its_tabs() {
    let mut workspace = workspace_with_account();
    workspace.rename_account("Main account").unwrap();
    workspace.add_tab("https://muse.ai/library").unwrap();
    let json = workspace.to_json().unwrap();
    let restored = Workspace::from_json(&json).unwrap();
    assert_eq!(restored.account_id(), workspace.account_id());
    assert_eq!(restored.account().unwrap().tabs.len(), 2);
    assert_eq!(restored.account().unwrap().name, "Main account");
    assert!(Workspace::from_json("{broken").is_err());
    assert!(workspace.rename_account("   ").is_err());
}

#[test]
fn untrusted_urls_are_not_accepted_as_website_quota_observations() {
    let mut workspace = workspace_with_account();
    let identity = workspace.active_browser_identity().unwrap();
    let observation = QuotaObservation::new(25.0, 100.0, "uses", 1000, None).unwrap();
    assert!(!workspace.apply_quota(
        identity,
        "https://muse.ai.evil.example/",
        observation.clone()
    ));
    assert!(!workspace.apply_quota(identity, "http://muse.ai/", observation.clone()));
    assert!(workspace.apply_quota(identity, "https://muse.ai/settings", observation));
    assert_eq!(
        workspace.account().unwrap().quota.remaining_ratio(),
        Some(0.75)
    );
}

#[test]
fn a_popup_from_a_background_tab_does_not_steal_the_selected_tab() {
    let mut workspace = workspace_with_account();
    let opener = workspace.active_browser_identity().unwrap();
    let second = workspace.add_tab("https://muse.ai/library").unwrap();
    workspace
        .open_popup(opener, "https://muse.ai/help")
        .unwrap();
    let account = workspace.account().unwrap();
    assert_eq!(account.tabs.len(), 3);
    assert_eq!(account.active_tab_id(), second);
    workspace.close_tab(opener.tab_id).unwrap();
    assert!(
        workspace
            .open_popup(opener, "https://muse.ai/help")
            .is_err()
    );
}

#[test]
fn closing_the_last_tab_creates_a_new_identity_with_a_return_home() {
    let mut workspace = workspace_with_account();
    let old = workspace.active_browser_identity().unwrap();
    workspace.close_tab(old.tab_id).unwrap();
    let new = workspace.active_browser_identity().unwrap();
    assert_ne!(old.tab_id, new.tab_id);
    assert!(!workspace.contains_identity(old));
    assert_eq!(
        workspace.account().unwrap().active_tab().unwrap().url,
        "https://muse.ai/"
    );
}

#[test]
fn disk_save_replaces_previous_state_and_corrupt_load_does_not_overwrite_it() {
    let directory = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../target/contract-fixtures")
        .join(uuid::Uuid::new_v4().to_string());
    let path = directory.join("workspace.json");
    let mut workspace = Workspace::new();
    workspace.ensure_account();
    workspace.rename_account("First").unwrap();
    workspace.save(&path).unwrap();
    workspace.rename_account("Second").unwrap();
    workspace.save(&path).unwrap();
    assert_eq!(
        Workspace::load(&path).unwrap().account().unwrap().name,
        "Second"
    );
    std::fs::write(&path, "{broken").unwrap();
    assert!(Workspace::load(&path).is_err());
    assert_eq!(std::fs::read_to_string(&path).unwrap(), "{broken");
    let _ = std::fs::remove_dir_all(directory);
}

#[test]
fn duplicate_page_identifiers_in_metadata_are_rejected() {
    let mut workspace = workspace_with_account();
    workspace.add_tab("https://muse.ai/library").unwrap();
    let mut value: serde_json::Value = serde_json::from_str(&workspace.to_json().unwrap()).unwrap();
    value["accounts"][0]["tabs"][1]["id"] = value["accounts"][0]["tabs"][0]["id"].clone();
    assert!(Workspace::from_json(&value.to_string()).is_err());
}

#[test]
fn a_stale_or_unavailable_quota_never_claims_to_be_current_remaining_usage() {
    let observation = QuotaObservation::new(25.0, 100.0, "uses", 1000, None).unwrap();
    assert_eq!(QuotaState::Stale(observation).remaining_ratio(), None);
    assert_eq!(
        QuotaState::Unavailable("Not signed in".into()).remaining_ratio(),
        None
    );
}

#[test]
fn transient_status_preserves_last_success_and_unlimited_timestamp() {
    let mut workspace = workspace_with_account();
    let identity = workspace.active_browser_identity().unwrap();
    workspace.apply_quota(
        identity,
        "https://muse.ai/",
        QuotaObservation::new(25., 100., "%", 1000, None).unwrap(),
    );
    workspace.expire_quotas(301001);
    workspace.apply_quota_status(
        identity,
        "https://muse.ai/",
        QuotaState::Unavailable("retry".into()),
    );
    let quota = || workspace.account().unwrap().quota.clone();
    assert_eq!(quota().observed_at(), Some(1000));
    assert!(quota().label().contains("75"));
    workspace.apply_quota_status(
        identity,
        "https://muse.ai/",
        QuotaState::Unlimited {
            observed_at: 400000,
        },
    );
    workspace.expire_quotas(800000);
    let quota = workspace.account().unwrap().quota.clone();
    assert_eq!(quota.observed_at(), Some(400000));
    assert!(quota.label().contains("Unlimited"));
    workspace.apply_quota_status(identity, "https://muse.ai/", QuotaState::LoggedOut);
    assert_eq!(workspace.account().unwrap().quota, QuotaState::LoggedOut);
    workspace.apply_quota(
        identity,
        "https://muse.ai/",
        QuotaObservation::new(0., 100., "%", 900000, None).unwrap(),
    );
    assert_eq!(
        workspace.account().unwrap().quota.remaining_ratio(),
        Some(1.)
    );
}

/// A data file written by an older version that had several accounts and
/// network settings. It must load, and saving must not drop anything.
const LEGACY_WORKSPACE: &str = r#"{
  "version": 1,
  "accounts": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "First",
      "tabs": [{"id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "url": "https://muse.ai/", "title": "Muse"}],
      "active_tab_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "network": {"mode": "custom_proxy", "proxy_id": "33333333-3333-4333-8333-333333333333"},
      "fingerprint": "basic",
      "browser_locale": {"language": "en-US", "time_zone": "Europe/Berlin"},
      "proxy_revision": "44444444-4444-4444-8444-444444444444",
      "transfer_origin": {"source": "other"}
    },
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "name": "Second",
      "tabs": [
        {"id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "url": "https://muse.ai/", "title": "Muse"},
        {"id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc", "url": "https://muse.ai/library", "title": "Library"}
      ],
      "active_tab_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      "network": "direct",
      "legacy_id": 7
    }
  ],
  "active_account": "22222222-2222-4222-8222-222222222222",
  "proxy_profiles": [{"id": "33333333-3333-4333-8333-333333333333", "name": "Old", "protocol": "http"}],
  "subscriptions": [{"id": "55555555-5555-4555-8555-555555555555", "nodes": []}],
  "groups": [{"name": "Team", "accounts": ["11111111-1111-4111-8111-111111111111"]}]
}"#;

#[test]
fn legacy_multi_account_files_load_the_selected_account_and_keep_all_data() {
    let mut workspace = Workspace::from_json(LEGACY_WORKSPACE).unwrap();
    let account = workspace.account().unwrap();
    assert_eq!(account.name, "Second");
    assert_eq!(account.tabs.len(), 2);
    assert_eq!(account.active_tab().unwrap().url, "https://muse.ai/library");
    let id = workspace.account_id().unwrap();
    assert_eq!(workspace.ensure_account(), id);

    workspace.rename_account("Renamed").unwrap();
    let saved: serde_json::Value = serde_json::from_str(&workspace.to_json().unwrap()).unwrap();
    let original: serde_json::Value = serde_json::from_str(LEGACY_WORKSPACE).unwrap();
    assert_eq!(saved["active_account"], original["active_account"]);
    assert_eq!(saved["accounts"][0]["name"], "Renamed");
    assert_eq!(saved["accounts"][0]["legacy_id"], 7);
    assert_eq!(saved["accounts"][1], original["accounts"][0]);
    for field in ["proxy_profiles", "subscriptions", "groups"] {
        assert_eq!(saved[field], original[field]);
    }
    let reloaded = Workspace::from_json(&saved.to_string()).unwrap();
    assert_eq!(reloaded.account().unwrap().name, "Renamed");
}

#[test]
fn without_a_selected_account_the_first_stored_account_is_used() {
    let mut value: serde_json::Value = serde_json::from_str(LEGACY_WORKSPACE).unwrap();
    value.as_object_mut().unwrap().remove("active_account");
    let workspace = Workspace::from_json(&value.to_string()).unwrap();
    assert_eq!(workspace.account().unwrap().name, "First");
    value["active_account"] = "99999999-9999-4999-8999-999999999999".into();
    let workspace = Workspace::from_json(&value.to_string()).unwrap();
    assert_eq!(workspace.account().unwrap().name, "First");
    let saved: serde_json::Value = serde_json::from_str(&workspace.to_json().unwrap()).unwrap();
    assert_eq!(saved["accounts"].as_array().unwrap().len(), 2);
}
