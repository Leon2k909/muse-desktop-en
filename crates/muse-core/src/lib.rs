//! Account, navigation and quota contracts independent of the native window.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use url::Url;
use uuid::Uuid;
mod extra_quota;
pub use extra_quota::{ExtraQuotaObservation, ExtraQuotaState};
mod display_preferences;
pub use display_preferences::{DisplayPreferences, ThemeMode};

pub const HOME_URL: &str = "https://muse.ai/";
/// Name given to the account the app creates on first start.
pub const DEFAULT_ACCOUNT_NAME: &str = "Muse";
pub type AccountId = Uuid;
pub type TabId = Uuid;
pub type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct BrowserIdentity {
    pub account_id: AccountId,
    pub tab_id: TabId,
    pub generation: u64,
}

#[derive(Clone, Debug)]
pub enum BrowserEvent {
    Title(String),
    Url(String),
    Loading(bool),
    History { back: bool, forward: bool },
    Error(String),
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct QuotaObservation {
    used: f64,
    limit: f64,
    unit: String,
    observed_at: u64,
    resets_at: Option<u64>,
}

impl QuotaObservation {
    pub fn new(
        used: f64,
        limit: f64,
        unit: &str,
        observed_at: u64,
        resets_at: Option<u64>,
    ) -> Result<Self> {
        let observation = Self {
            used,
            limit,
            unit: unit.into(),
            observed_at,
            resets_at,
        };
        observation.validate()?;
        Ok(observation)
    }

    fn validate(&self) -> Result<()> {
        if !self.used.is_finite()
            || !self.limit.is_finite()
            || self.used < 0.0
            || self.limit <= 0.0
            || self.used > self.limit
            || self.unit.trim().is_empty()
        {
            return Err("Invalid quota data".into());
        }
        Ok(())
    }

    pub fn remaining(&self) -> f64 {
        self.limit - self.used
    }
    pub fn limit(&self) -> f64 {
        self.limit
    }
    pub fn unit(&self) -> &str {
        &self.unit
    }
    pub fn observed_at(&self) -> u64 {
        self.observed_at
    }
    pub fn resets_at(&self) -> Option<u64> {
        self.resets_at
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub enum QuotaState {
    #[default]
    Unknown,
    Known(QuotaObservation),
    Stale(QuotaObservation),
    Unavailable(String),
    Syncing,
    LoggedOut,
    Unlimited {
        observed_at: u64,
    },
    StaleUnlimited {
        observed_at: u64,
    },
}

impl QuotaState {
    pub fn observed_at(&self) -> Option<u64> {
        match self {
            Self::Known(v) | Self::Stale(v) => Some(v.observed_at),
            Self::Unlimited { observed_at } | Self::StaleUnlimited { observed_at } => {
                Some(*observed_at)
            }
            _ => None,
        }
    }
    pub fn at_time(self, now: u64) -> Self {
        match self {
            Self::Known(value)
                if value.observed_at > now.saturating_add(30_000)
                    || now.saturating_sub(value.observed_at) >= 300_000
                    || value.resets_at.is_some_and(|reset| reset <= now) =>
            {
                Self::Stale(value)
            }
            Self::Unlimited { observed_at }
                if observed_at > now.saturating_add(30_000)
                    || now.saturating_sub(observed_at) >= 300_000 =>
            {
                Self::StaleUnlimited { observed_at }
            }
            state => state,
        }
    }
    pub fn remaining_ratio(&self) -> Option<f64> {
        match self {
            Self::Known(value) if value.validate().is_ok() => Some(value.remaining() / value.limit),
            _ => None,
        }
    }

    pub fn label(&self) -> String {
        match self {
            Self::Unknown => "Quota not read yet".into(),
            Self::Known(v) if v.unit == "%" => format!("{:.0}% left", v.remaining()),
            Self::Known(v) => format!("{:.0}/{:.0} {} left", v.remaining(), v.limit, v.unit),
            Self::Stale(v) => format!("{} · stale", Self::Known(v.clone()).label()),
            Self::Unavailable(reason) => reason.clone(),
            Self::Syncing => "Syncing quota…".into(),
            Self::LoggedOut => "Sign in to Muse first".into(),
            Self::Unlimited { .. } => "Unlimited on current plan".into(),
            Self::StaleUnlimited { .. } => "Unlimited on current plan · stale".into(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Tab {
    pub id: TabId,
    pub url: String,
    pub title: String,
    #[serde(skip, default = "initial_generation")]
    pub generation: u64,
    #[serde(skip)]
    pub loading: bool,
    #[serde(skip)]
    pub can_go_back: bool,
    #[serde(skip)]
    pub can_go_forward: bool,
    #[serde(skip)]
    pub error: Option<String>,
}

fn initial_generation() -> u64 {
    1
}

impl Tab {
    fn new(url: &str) -> Self {
        Self {
            id: Uuid::new_v4(),
            url: url.into(),
            title: "Muse".into(),
            generation: 1,
            loading: false,
            can_go_back: false,
            can_go_forward: false,
            error: None,
        }
    }
}

/// The Muse account used by the app. It owns one browser profile and its tabs.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Account {
    pub id: AccountId,
    pub name: String,
    pub tabs: Vec<Tab>,
    active_tab_id: TabId,
    #[serde(skip)]
    pub quota: QuotaState,
    #[serde(skip)]
    pub extra_quota: ExtraQuotaState,
    /// Fields written by other versions of the app. They are not used here and
    /// are written back unchanged so that no stored data is lost.
    #[serde(flatten)]
    retained: Map<String, Value>,
}

impl Account {
    fn new() -> Self {
        let tab = Tab::new(HOME_URL);
        Self {
            id: Uuid::new_v4(),
            name: DEFAULT_ACCOUNT_NAME.into(),
            active_tab_id: tab.id,
            tabs: vec![tab],
            quota: QuotaState::Unknown,
            extra_quota: ExtraQuotaState::Unknown,
            retained: Map::new(),
        }
    }
    pub fn profile_dir(&self, root: &Path) -> PathBuf {
        root.join(self.id.to_string())
    }
    pub fn active_tab(&self) -> Option<&Tab> {
        self.tabs.iter().find(|tab| tab.id == self.active_tab_id)
    }
    pub fn active_tab_id(&self) -> TabId {
        self.active_tab_id
    }
    pub fn tab(&self, id: TabId) -> Option<&Tab> {
        self.tabs.iter().find(|tab| tab.id == id)
    }
    /// The identity of one of this account's current tabs.
    pub fn identity(&self, tab_id: TabId) -> Option<BrowserIdentity> {
        self.tab(tab_id).map(|tab| BrowserIdentity {
            account_id: self.id,
            tab_id: tab.id,
            generation: tab.generation,
        })
    }
}

fn clean_name(name: &str) -> Result<String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Account name cannot be empty".into());
    }
    Ok(name.chars().take(40).collect())
}

/// Shape of `workspace.json`. Older versions of the app stored several
/// accounts; only the selected one (else the first) is used, and the other
/// entries are written back as they were.
#[derive(Serialize, Deserialize)]
struct StoredWorkspace {
    version: u32,
    #[serde(default)]
    accounts: Vec<Value>,
    #[serde(default)]
    active_account: Option<AccountId>,
    #[serde(flatten)]
    retained: Map<String, Value>,
}

#[derive(Clone, Debug)]
pub struct Workspace {
    account: Option<Account>,
    /// Entries of other accounts found in an older data file. Never loaded.
    retained_accounts: Vec<Value>,
    /// Top-level fields this version does not use.
    retained: Map<String, Value>,
}

impl Default for Workspace {
    fn default() -> Self {
        Self::new()
    }
}

impl Workspace {
    pub fn new() -> Self {
        Self {
            account: None,
            retained_accounts: Vec::new(),
            retained: Map::new(),
        }
    }

    /// Makes sure the workspace has its account, creating the default one
    /// when the data file has none.
    pub fn ensure_account(&mut self) -> AccountId {
        self.account.get_or_insert_with(Account::new).id
    }

    pub fn account(&self) -> Option<&Account> {
        self.account.as_ref()
    }
    pub fn account_id(&self) -> Option<AccountId> {
        self.account.as_ref().map(|account| account.id)
    }

    /// The account, if `id` is its ID. IDs can come from older saved state.
    pub fn account_with_id(&self, id: AccountId) -> Option<&Account> {
        self.account().filter(|account| account.id == id)
    }

    /// Display state such as cached quota may be restored directly.
    pub fn account_mut(&mut self) -> Option<&mut Account> {
        self.account.as_mut()
    }

    fn current(&mut self) -> Result<&mut Account> {
        self.account
            .as_mut()
            .ok_or_else(|| "Account not found".into())
    }

    pub fn rename_account(&mut self, name: &str) -> Result<()> {
        let name = clean_name(name)?;
        self.current()?.name = name;
        Ok(())
    }

    pub fn add_tab(&mut self, url: &str) -> Result<TabId> {
        let url = normalize_web_url(url)?;
        let account = self.current()?;
        let tab = Tab::new(&url);
        let id = tab.id;
        account.tabs.push(tab);
        account.active_tab_id = id;
        Ok(id)
    }

    pub fn open_popup(&mut self, opener: BrowserIdentity, url: &str) -> Result<TabId> {
        if !self.contains_identity(opener) {
            return Err("The popup's source page is no longer valid".into());
        }
        let was_active = self.active_browser_identity() == Some(opener);
        let previous_tab = self.account.as_ref().map(|account| account.active_tab_id);
        let id = self.add_tab(url)?;
        if !was_active
            && let Some(account) = self.account.as_mut()
            && let Some(previous) = previous_tab
        {
            account.active_tab_id = previous;
        }
        Ok(id)
    }

    pub fn select_tab(&mut self, tab_id: TabId) -> Result<()> {
        let account = self.current()?;
        if account.tab(tab_id).is_none() {
            return Err("Page not found".into());
        }
        account.active_tab_id = tab_id;
        Ok(())
    }

    pub fn close_tab(&mut self, tab_id: TabId) -> Result<()> {
        let account = self.current()?;
        let index = account
            .tabs
            .iter()
            .position(|t| t.id == tab_id)
            .ok_or("Page not found")?;
        account.tabs.remove(index);
        if account.tabs.is_empty() {
            account.tabs.push(Tab::new(HOME_URL));
        }
        if account.active_tab_id == tab_id {
            account.active_tab_id = account.tabs[index.min(account.tabs.len() - 1)].id;
        }
        Ok(())
    }

    pub fn restart_tab(&mut self, id: TabId) -> Result<()> {
        let tab = self
            .current()?
            .tabs
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or("Page not found")?;
        tab.generation = tab
            .generation
            .checked_add(1)
            .ok_or("Page generation exhausted")?;
        tab.loading = true;
        tab.can_go_back = false;
        tab.can_go_forward = false;
        tab.error = None;
        Ok(())
    }

    /// Gives every tab a new generation so the browser is rebuilt and late
    /// events from the old pages are ignored.
    pub fn restart_tabs(&mut self) -> Result<()> {
        let account = self.current()?;
        if account.tabs.iter().any(|tab| tab.generation == u64::MAX) {
            return Err("Page generation exhausted".into());
        }
        for tab in &mut account.tabs {
            tab.generation += 1;
            tab.loading = false;
            tab.can_go_back = false;
            tab.can_go_forward = false;
            tab.error = None;
        }
        Ok(())
    }

    pub fn active_browser_identity(&self) -> Option<BrowserIdentity> {
        let account = self.account()?;
        account.identity(account.active_tab_id)
    }

    pub fn contains_identity(&self, identity: BrowserIdentity) -> bool {
        self.account().is_some_and(|a| {
            a.id == identity.account_id
                && a.tabs
                    .iter()
                    .any(|t| t.id == identity.tab_id && t.generation == identity.generation)
        })
    }

    pub fn apply_browser_event(&mut self, identity: BrowserIdentity, event: BrowserEvent) -> bool {
        if !self.contains_identity(identity) {
            return false;
        }
        let Some(tab) = self
            .account
            .as_mut()
            .and_then(|a| a.tabs.iter_mut().find(|t| t.id == identity.tab_id))
        else {
            return false;
        };
        match event {
            BrowserEvent::Title(title) => tab.title = title.chars().take(100).collect(),
            BrowserEvent::Url(url) => match normalize_web_url(&url) {
                Ok(url) => {
                    tab.url = url;
                    tab.error = None;
                }
                Err(_) => return false,
            },
            BrowserEvent::Loading(loading) => {
                tab.loading = loading;
                if loading {
                    tab.error = None;
                }
            }
            BrowserEvent::History { back, forward } => {
                tab.can_go_back = back;
                tab.can_go_forward = forward;
            }
            BrowserEvent::Error(error) => {
                tab.error = Some(error);
                tab.loading = false;
            }
        }
        true
    }

    pub fn apply_quota(
        &mut self,
        identity: BrowserIdentity,
        source_url: &str,
        observation: QuotaObservation,
    ) -> bool {
        if !trusted_muse_url(source_url)
            || observation.validate().is_err()
            || !self.contains_identity(identity)
        {
            return false;
        }
        let Some(account) = self.account.as_mut() else {
            return false;
        };
        if account
            .quota
            .observed_at()
            .is_some_and(|time| observation.observed_at < time)
        {
            return false;
        }
        account.quota = QuotaState::Known(observation);
        true
    }

    pub fn apply_quota_status(
        &mut self,
        identity: BrowserIdentity,
        source_url: &str,
        mut state: QuotaState,
    ) -> bool {
        if !trusted_muse_url(source_url)
            || !self.contains_identity(identity)
            || matches!(state, QuotaState::Known(_) | QuotaState::Stale(_))
        {
            return false;
        }
        let Some(account) = self.account.as_mut() else {
            return false;
        };
        if state
            .observed_at()
            .zip(account.quota.observed_at())
            .is_some_and(|(incoming, current)| incoming < current)
        {
            return false;
        }
        if account.quota == state {
            return false;
        }
        // Failure/absence is not a new successful observation. Keep the
        // original value and timestamp; logout remains authoritative.
        if matches!(
            state,
            QuotaState::Unknown | QuotaState::Syncing | QuotaState::Unavailable(_)
        ) {
            state = match &account.quota {
                QuotaState::Known(q) | QuotaState::Stale(q) => QuotaState::Stale(q.clone()),
                QuotaState::Unlimited { observed_at }
                | QuotaState::StaleUnlimited { observed_at } => QuotaState::StaleUnlimited {
                    observed_at: *observed_at,
                },
                _ => state,
            };
        }
        if matches!(state, QuotaState::LoggedOut) {
            account.extra_quota = ExtraQuotaState::Unknown;
        }
        account.quota = state;
        true
    }

    pub fn apply_extra_quota(
        &mut self,
        identity: BrowserIdentity,
        source_url: &str,
        observation: ExtraQuotaObservation,
    ) -> bool {
        if !trusted_muse_url(source_url) || !self.contains_identity(identity) {
            return false;
        }
        let Some(account) = self.account.as_mut() else {
            return false;
        };
        if matches!(account.quota, QuotaState::LoggedOut)
            || account
                .quota
                .observed_at()
                .is_some_and(|at| at > observation.observed_at())
            || account
                .extra_quota
                .observed_at()
                .is_some_and(|at| at >= observation.observed_at())
        {
            return false;
        }
        account.extra_quota = ExtraQuotaState::Known(observation);
        true
    }

    pub fn expire_quotas(&mut self, now: u64) -> bool {
        let Some(account) = self.account.as_mut() else {
            return false;
        };
        let state = account.quota.clone().at_time(now);
        let extra = account.extra_quota.clone().at_time(now);
        let changed = state != account.quota || extra != account.extra_quota;
        account.quota = state;
        account.extra_quota = extra;
        changed
    }

    pub fn to_json(&self) -> Result<String> {
        let mut accounts = Vec::with_capacity(self.retained_accounts.len() + 1);
        if let Some(account) = &self.account {
            accounts.push(serde_json::to_value(account).map_err(|e| e.to_string())?);
        }
        accounts.extend(self.retained_accounts.iter().cloned());
        serde_json::to_string_pretty(&StoredWorkspace {
            version: 1,
            accounts,
            active_account: self.account_id(),
            retained: self.retained.clone(),
        })
        .map_err(|e| e.to_string())
    }

    pub fn from_json(json: &str) -> Result<Self> {
        let stored: StoredWorkspace = serde_json::from_str(json)
            .map_err(|e| format!("Account file could not be read: {e}"))?;
        if stored.version != 1 {
            return Err("Unsupported account file version".into());
        }
        let mut accounts = stored.accounts;
        let selected = stored
            .active_account
            .and_then(|id| {
                accounts.iter().position(|value| {
                    value
                        .get("id")
                        .and_then(|id| serde_json::from_value::<AccountId>(id.clone()).ok())
                        == Some(id)
                })
            })
            .or_else(|| (!accounts.is_empty()).then_some(0));
        let account = match selected {
            Some(index) => {
                let account: Account = serde_json::from_value(accounts.remove(index))
                    .map_err(|e| format!("Account file could not be read: {e}"))?;
                let mut tab_ids = std::collections::HashSet::new();
                if account.tabs.is_empty() || account.active_tab().is_none() {
                    return Err("Invalid account or page ID in account file".into());
                }
                for tab in &account.tabs {
                    if !tab_ids.insert(tab.id) || normalize_web_url(&tab.url).is_err() {
                        return Err("Account file has duplicate pages or invalid URLs".into());
                    }
                }
                Some(account)
            }
            None => None,
        };
        Ok(Self {
            account,
            retained_accounts: accounts,
            retained: stored.retained,
        })
    }

    pub fn load(path: &Path) -> Result<Self> {
        match fs::read_to_string(path) {
            Ok(json) => Self::from_json(&json),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Self::new()),
            Err(error) => Err(format!("Could not read account file: {error}")),
        }
    }

    pub fn save(&self, path: &Path) -> Result<()> {
        let parent = path.parent().ok_or("Invalid account file path")?;
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        let temporary = parent.join(format!(".workspace-{}.tmp", Uuid::new_v4()));
        let result = (|| -> std::io::Result<()> {
            let mut file = fs::OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(&temporary)?;
            file.write_all(self.to_json().map_err(std::io::Error::other)?.as_bytes())?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temporary, path)
        })();
        if result.is_err() {
            let _ = fs::remove_file(&temporary);
        }
        result.map_err(|e| format!("Failed to save account data: {e}"))
    }
}

pub fn trusted_muse_url(input: &str) -> bool {
    Url::parse(input).ok().is_some_and(|url| {
        url.scheme() == "https"
            && matches!(url.host_str(), Some("muse.ai" | "www.muse.ai"))
            && url.port_or_known_default() == Some(443)
            && url[url::Position::BeforeUsername..url::Position::BeforeHost].is_empty()
    })
}

pub fn normalize_web_url(input: &str) -> Result<String> {
    let input = input.trim();
    let url = Url::parse(input).map_err(|_| "Invalid URL format")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url[url::Position::BeforeUsername..url::Position::BeforeHost].is_empty()
    {
        return Err("Only HTTP/HTTPS URLs without credentials are allowed".into());
    }
    Ok(url.into())
}
