use super::chrome::{avatar, glyph, icon_button};
use super::*;
use std::{cell::Cell, rc::Rc};

#[derive(Clone, Copy, PartialEq)]
pub(super) struct AccountDetail {
    account: AccountId,
    anchor_y: Pixels,
    keyboard: bool,
}

fn reset_label(at: Option<u64>) -> String {
    at.and_then(crate::platform::local_time)
        .map(|time| format!("Resets {}/{}", time.month, time.day))
        .unwrap_or_else(|| "Reset time pending sync".into())
}
fn used_percent(quota: &muse_core::QuotaState) -> Option<f64> {
    match quota {
        muse_core::QuotaState::Stale(q) => {
            muse_core::QuotaState::Known(q.clone()).remaining_ratio()
        }
        q => q.remaining_ratio(),
    }
    .map(|r| (1. - r) * 100.)
}
fn extra_pill(state: &muse_core::ExtraQuotaState) -> String {
    match state {
        muse_core::ExtraQuotaState::Known(value) | muse_core::ExtraQuotaState::Stale(value) => {
            let text = value
                .label()
                .replace("已使用 ", "")
                .replace("（剩余 ", " · left ")
                .replace("(剩余 ", " · left ")
                .replace(['）', ')'], "")
                .replace("个口令", "");
            format!("Extra {text}")
        }
        _ => "Extra pending sync".into(),
    }
}

const SEGMENTS: usize = 20;
fn plan_usage(quota: &muse_core::QuotaState) -> (Option<f64>, bool, String) {
    let used = used_percent(quota);
    let exhausted = used == Some(100.);
    let label = match used {
        Some(value) if value > 0. && value.round() == 0. => "<1%".into(),
        Some(value) if !exhausted && value.round() == 100. => ">99%".into(),
        Some(value) => format!("{value:.0}%"),
        None => match quota {
            muse_core::QuotaState::Unlimited { .. }
            | muse_core::QuotaState::StaleUnlimited { .. } => "Unlimited",
            muse_core::QuotaState::LoggedOut => "Signed out",
            muse_core::QuotaState::Stale(_) => "Needs refresh",
            muse_core::QuotaState::Unavailable(_) => "Sync failed",
            _ => "Pending sync",
        }
        .into(),
    };
    (used, exhausted, label)
}

fn filled_segments(used: f64) -> usize {
    if used <= 0. {
        0
    } else if used >= 100. {
        SEGMENTS
    } else {
        ((used * SEGMENTS as f64 / 100.).round() as usize).clamp(1, SEGMENTS - 1)
    }
}

fn segment_color(index: usize) -> u32 {
    const ORANGE_INDEX: usize = (SEGMENTS - 1) * 7 / 10;
    let orange = tone(0xF39A46, 0xFFB76C);
    let (start, end, fraction) = if index <= ORANGE_INDEX {
        (colors().blue, orange, index as f32 / ORANGE_INDEX as f32)
    } else {
        (
            orange,
            colors().danger,
            (index - ORANGE_INDEX) as f32 / (SEGMENTS - 1 - ORANGE_INDEX) as f32,
        )
    };
    let channel = |shift: u32| {
        let from = ((start >> shift) & 255) as f32;
        let to = ((end >> shift) & 255) as f32;
        ((from + (to - from) * fraction).round() as u32) << shift
    };
    channel(16) | channel(8) | channel(0)
}

fn quota_meter(used: Option<f64>, height: f32, gap: f32) -> Div {
    div()
        .w_full()
        .h(px(height))
        .flex()
        .gap(px(gap))
        .when_some(used, |meter, used| {
            let filled = filled_segments(used);
            meter.children((0..SEGMENTS).map(|index| {
                let color = if index < filled {
                    segment_color(index)
                } else {
                    tone(0xD5D6DC, 0x62636E)
                };
                div().flex_1().h_full().rounded(px(1.5)).bg(rgb(color))
            }))
        })
}

#[inline(never)]
fn account_row_summary(account: &muse_core::Account) -> Div {
    let (used, exhausted, status) = plan_usage(&account.quota);
    let label = match used {
        Some(_) => format!("Weekly used {status}"),
        None => format!("Weekly: {status}"),
    };
    let color = if exhausted {
        colors().danger
    } else if used.is_some() {
        colors().blue
    } else {
        colors().secondary
    };
    div()
        .flex_1()
        .min_w_0()
        .flex()
        .flex_col()
        .gap_1()
        .child(
            div()
                .flex()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .line_clamp(1)
                        .text_ellipsis()
                        .font_weight(FontWeight::MEDIUM)
                        .child(account.name.clone()),
                )
                .child(
                    div()
                        .flex_none()
                        .whitespace_nowrap()
                        .text_size(px(11.))
                        .text_color(rgb(color))
                        .child(label),
                ),
        )
        .child(quota_meter(used, 7., 2.))
}

impl MuseWindow {
    pub(super) fn prepare_account_rows(&mut self, window: &Window, cx: &mut Context<Self>) {
        let current = self.workspace.account_id();
        self.account_focus.retain(|id, _| Some(*id) == current);
        self.account_keyboard_focus = self.account_keyboard_focus.filter(|id| {
            self.account_focus
                .get(id)
                .is_some_and(|handle| handle.is_focused(window))
        });
        if let Some(id) = current {
            self.account_focus
                .entry(id)
                .or_insert_with(|| cx.focus_handle().tab_stop(true));
        }
    }

    #[inline(never)]
    fn render_account_row(
        &self,
        account: &muse_core::Account,
        compact: bool,
        cx: &Context<Self>,
    ) -> Stateful<Div> {
        let id = account.id;
        let active = !self.show_start_page;
        let anchor_y = Rc::new(Cell::new(px(0.)));
        let measure = anchor_y.clone();
        div()
            .id(id)
            .relative()
            .flex_none()
            .rounded_lg()
            .cursor_pointer()
            .mx_2()
            .mb_1()
            .track_focus(&self.account_focus[&id])
            .when(!active, |element| {
                element.hover(|style| style.bg(rgb(colors().fill_hover)))
            })
            .when(active, |element| {
                element
                    .bg(rgb(colors().selected))
                    .hover(|style| style.bg(rgb(tone(0xD8E3F5, 0x384862))))
            })
            .when(self.account_keyboard_focus == Some(id), |element| {
                element.child(
                    div()
                        .absolute()
                        .left(px(3.))
                        .top(px(if compact { 15. } else { 21. }))
                        .w(px(3.))
                        .h(px(16.))
                        .rounded_full()
                        .bg(rgb(colors().blue)),
                )
            })
            .when(compact, |element| {
                element
                    .h(px(44.))
                    .flex()
                    .items_center()
                    .justify_center()
                    .child(self.account_avatar(account, 30., active))
            })
            .when(!compact, |element| {
                element
                    .px_3()
                    .h(px(58.))
                    .flex()
                    .items_center()
                    .gap_2()
                    .child(self.account_avatar(account, 38., active))
                    .child(account_row_summary(account))
            })
            .child(
                canvas(
                    move |area, _, _| measure.set(area.center().y),
                    |_, _, _, _| {},
                )
                .absolute()
                .inset_0(),
            )
            .on_hover(cx.listener(move |this, hovered: &bool, window, cx| {
                this.hover_account(id, *hovered, window, cx)
            }))
            .on_click(cx.listener(|this, _, window, cx| this.open_account(window, cx)))
            .on_key_down(cx.listener(move |this, event: &KeyDownEvent, window, cx| {
                let key = &event.keystroke;
                match key.key.as_str() {
                    "enter" | "space" => this.open_account(window, cx),
                    "f2" => this.open_account_settings(window, cx),
                    "i" if !key.modifiers.control && !key.modifiers.alt => {
                        if this
                            .account_detail
                            .is_some_and(|detail| detail.account == id && detail.keyboard)
                        {
                            this.clear_account_detail(cx);
                        } else {
                            this.account_detail = Some(AccountDetail {
                                account: id,
                                anchor_y: anchor_y.get(),
                                keyboard: true,
                            });
                            cx.notify();
                        }
                    }
                    _ => return,
                }
                cx.stop_propagation();
            }))
    }
}

impl MuseWindow {
    pub(super) fn render_account_cards(&self, width: f32, cx: &Context<Self>) -> Div {
        // Each sidebar variant renders in its own small stack frame. Debug builds on
        // Windows run GPUI on a 1 MB main-thread stack and builder chains are large.
        if width < 200. {
            self.render_compact_accounts(cx).w(px(width))
        } else {
            self.render_expanded_accounts(width, cx)
        }
    }

    #[inline(never)]
    fn render_detail_content(&self, account: &muse_core::Account, cx: &Context<Self>) -> Div {
        let id = account.id;
        let active = !self.show_start_page;
        let refreshing = self.refresh_accounts.contains_key(&id);
        let (used, exhausted, percent) = plan_usage(&account.quota);
        let reset = match &account.quota {
            muse_core::QuotaState::Known(value) | muse_core::QuotaState::Stale(value) => {
                value.resets_at()
            }
            _ => None,
        };
        let plan = self
            .plan_labels
            .get(&id)
            .map(|label| label.trim_start_matches("Muse").trim().to_owned())
            .filter(|label| !label.is_empty());
        let stale = (self.cached_accounts.contains(&id)
            || matches!(
                account.quota,
                muse_core::QuotaState::Stale(_) | muse_core::QuotaState::StaleUnlimited { .. }
            ))
        .then_some(
            if reset.is_some_and(|at| at <= crate::page_observer::now_ms()) {
                "Old cycle"
            } else {
                "Stale"
            },
        );
        let status = if self.browsers.account_sleeping(id) {
            "Sleeping"
        } else if self.browsers.account_ready(id) {
            "Running"
        } else if self.browsers.account_running(id) {
            "Starting"
        } else {
            "Not started"
        };
        div()
            .w_full()
            .p_3()
            .relative()
            .flex_none()
            .flex()
            .flex_col()
            .gap(px(10.))
            .child(
                div()
                    .w_full()
                    .flex()
                    .items_center()
                    .gap_2()
                    .child(
                        div()
                            .relative()
                            .flex_none()
                            .when(exhausted && !active, |element| element.opacity(0.6))
                            .child(self.account_avatar(account, 40., active)),
                    )
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .flex()
                            .flex_col()
                            .gap(px(2.))
                            .child(
                                div()
                                    .flex()
                                    .items_center()
                                    .gap_1()
                                    .child(
                                        div()
                                            .min_w_0()
                                            .line_clamp(1)
                                            .text_ellipsis()
                                            .text_size(px(14.))
                                            .font_weight(FontWeight::MEDIUM)
                                            .child(account.name.clone()),
                                    )
                                    .when_some(plan, |row, plan| {
                                        row.child(
                                            div()
                                                .flex_none()
                                                .max_w(px(70.))
                                                .line_clamp(1)
                                                .text_ellipsis()
                                                .px_1()
                                                .rounded_sm()
                                                .bg(rgb(colors().fill))
                                                .text_size(px(11.))
                                                .text_color(rgb(colors().secondary))
                                                .child(plan),
                                        )
                                    })
                                    .child(
                                        div()
                                            .flex_none()
                                            .text_size(px(11.))
                                            .text_color(rgb(colors().secondary))
                                            .child(status),
                                    ),
                            ),
                    )
                    .child(icon_button(
                        "account-refresh",
                        "reload",
                        "Refresh quota",
                        !refreshing,
                        refreshing,
                        cx.listener(move |this, _, window, cx| {
                            cx.stop_propagation();
                            this.refresh_account(id, window, cx);
                        }),
                    ))
                    .child(icon_button(
                        "account-edit",
                        "pencil",
                        "Account settings",
                        true,
                        false,
                        cx.listener(move |this, _, window, cx| {
                            cx.stop_propagation();
                            this.open_account_settings(window, cx);
                        }),
                    )),
            )
            // Quota label, percentage and segmented meter.
            .child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(6.))
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .justify_between()
                            .child(
                                div()
                                    .text_size(px(12.))
                                    .text_color(rgb(colors().secondary))
                                    .flex()
                                    .items_center()
                                    .gap_2()
                                    .child("Plan quota used")
                                    .when_some(stale, |row, label| row.child(label))
                                    .when(refreshing, |row| row.child("Refreshing")),
                            )
                            .child(
                                div()
                                    .text_size(px(12.))
                                    .font_weight(FontWeight::MEDIUM)
                                    .text_color(rgb(if exhausted {
                                        colors().danger
                                    } else if used.is_some() {
                                        colors().blue
                                    } else {
                                        colors().muted
                                    }))
                                    .child(percent),
                            ),
                    )
                    .child(quota_meter(used, 8., 3.)),
            )
            // Reset date and invitation quota.
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .gap_2()
                    .child(
                        div()
                            .flex_none()
                            .text_size(px(11.))
                            .text_color(rgb(colors().muted))
                            .child(reset_label(reset)),
                    )
                    .child(
                        div().min_w_0().flex().items_center().gap_1().child(
                            div()
                                .min_w_0()
                                .text_size(px(11.))
                                .font_weight(FontWeight::MEDIUM)
                                .text_color(rgb(colors().secondary))
                                .child(extra_pill(&account.extra_quota)),
                        ),
                    ),
            )
            // Invite code (click to copy) and how many friends redeemed it.
            .child(self.render_invite_row(id, cx))
    }

    fn hover_account(
        &mut self,
        id: AccountId,
        hovered: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if hovered {
            if cx.has_active_drag() {
                return;
            }
            if self.avatars.is_animated(id)
                && self.avatar_hover.is_none_or(|(current, _)| current != id)
            {
                self.avatar_hover = Some((id, Instant::now()));
                cx.notify();
            }
            if self.sidebar_dragging {
                return;
            }
            if self
                .account_detail
                .is_some_and(|detail| detail.account == id)
            {
                self.detail_open_timer = None;
                self.detail_close_timer = None;
                return;
            }
            let detail = AccountDetail {
                account: id,
                anchor_y: window.mouse_position().y,
                keyboard: false,
            };
            self.detail_open_timer = Some((
                id,
                cx.spawn_in(window, async move |this, cx| {
                    cx.background_executor()
                        .timer(Duration::from_millis(270))
                        .await;
                    let _ = this.update_in(cx, |this, _, cx| {
                        this.account_detail = Some(detail);
                        cx.notify();
                    });
                }),
            ));
        } else {
            if self.avatar_hover.is_some_and(|(current, _)| current == id) {
                self.avatar_hover = None;
                cx.notify();
            }
            if self
                .detail_open_timer
                .as_ref()
                .is_some_and(|(pending, _)| *pending == id)
            {
                self.detail_open_timer = None;
            }
            if self
                .account_detail
                .is_some_and(|detail| detail.account == id && !detail.keyboard)
            {
                self.schedule_detail_close(id, window, cx);
            }
        }
    }

    fn schedule_detail_close(
        &mut self,
        id: AccountId,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.detail_close_timer = Some(cx.spawn_in(window, async move |this, cx| {
            cx.background_executor()
                .timer(Duration::from_millis(220))
                .await;
            let _ = this.update_in(cx, |this, window, cx| {
                if this
                    .account_detail
                    .is_some_and(|detail| detail.account == id && !detail.keyboard)
                    && !this
                        .detail_bounds
                        .get()
                        .is_some_and(|bounds| bounds.contains(&window.mouse_position()))
                {
                    this.clear_account_detail(cx);
                }
            });
        }));
    }

    pub(super) fn clear_account_detail(&mut self, cx: &mut Context<Self>) {
        self.detail_open_timer = None;
        self.detail_close_timer = None;
        self.detail_bounds.set(None);
        self.detail_occlusion.borrow_mut().clear();
        if self.account_detail.take().is_some() {
            cx.notify();
        }
    }

    #[inline(never)]
    pub(super) fn render_account_detail(
        &self,
        side: f32,
        viewport: Size<Pixels>,
        cx: &Context<Self>,
    ) -> Option<AnyElement> {
        let detail = self.account_detail?;
        let account = self.workspace.account_with_id(detail.account)?;
        let width = (f32::from(viewport.width) - side - 8.).clamp(1., 370.);
        let max_height = (f32::from(viewport.height) - 60.).clamp(1., 335.);
        let top = (detail.anchor_y - px(35.)).max(px(36.));
        let id = detail.account;
        let bounds = self.detail_bounds.clone();
        let occlusion = self.detail_occlusion.clone();
        Some(
            anchored()
                .position(point(px(side), top))
                .snap_to_window_with_margin(px(8.))
                .child(
                    div()
                        .id("account-detail")
                        .relative()
                        .w(px(width))
                        .rounded_lg()
                        .border_1()
                        .border_color(rgb(colors().line))
                        .bg(rgb(colors().panel))
                        .shadow_lg()
                        .child(
                            canvas(
                                move |area, window, _| {
                                    bounds.set(Some(area));
                                    let _ = occlusion.borrow_mut().place(window, area);
                                },
                                |_, _, _, _| {},
                            )
                            .absolute()
                            .inset_0(),
                        )
                        .child(
                            div()
                                .id("account-detail-scroll")
                                .w_full()
                                .max_h(px(max_height))
                                .overflow_y_scroll()
                                .occlude()
                                .on_mouse_move(cx.listener(|this, _: &MouseMoveEvent, _, _| {
                                    this.detail_open_timer = None;
                                    this.detail_close_timer = None;
                                }))
                                .on_hover(cx.listener(move |this, hovered: &bool, window, cx| {
                                    if !*hovered && !detail.keyboard {
                                        this.schedule_detail_close(id, window, cx);
                                    }
                                }))
                                .child(self.render_detail_content(account, cx)),
                        ),
                )
                .into_any_element(),
        )
    }

    fn render_invite_row(&self, id: AccountId, cx: &Context<Self>) -> Div {
        let row = div()
            .pt(px(8.))
            .border_t_1()
            .border_color(rgb(colors().line))
            .flex()
            .items_center()
            .gap_2();
        let Some(invite) = self.invites.get(&id) else {
            return row
                .child(
                    div()
                        .flex_none()
                        .text_size(px(11.))
                        .text_color(rgb(colors().muted))
                        .child("Invite code"),
                )
                .child(
                    div()
                        .min_w_0()
                        .overflow_hidden()
                        .whitespace_nowrap()
                        .text_size(px(11.))
                        .text_color(rgb(colors().muted))
                        .child("Waiting for invite info"),
                );
        };
        let code = invite.code.clone();
        let mut counts = Vec::new();
        if let Some(redeemed) = invite.redeemed {
            counts.push(format!("{redeemed} invited"));
        }
        if let Some(remaining) = invite.remaining {
            counts.push(format!("{remaining} left"));
        }
        let oldest_count = [invite.remaining_at, invite.redeemed_at, invite.earned_at]
            .into_iter()
            .flatten()
            .min()
            .unwrap_or(invite.observed_at);
        let age = crate::page_observer::now_ms().saturating_sub(oldest_count) / 60_000;
        let synced = match age {
            0 => "Synced just now".to_owned(),
            1..=59 => format!("Synced {age} min ago"),
            _ => format!("Synced {} h ago", age / 60),
        };
        let detail = Some(
            invite
                .earned
                .as_ref()
                .map(|earned| format!("{earned} tokens earned · "))
                .unwrap_or_default()
                + &synced
                + " · Passive sync; fields not returned keep old values",
        );
        row.child(
            div()
                .flex_none()
                .text_size(px(11.))
                .text_color(rgb(colors().muted))
                .child("Invite code"),
        )
        .child(
            div()
                .id(SharedString::from(format!("invite-code-{id}")))
                .flex_none()
                .h(px(22.))
                .px(px(6.))
                .rounded_md()
                .bg(rgb(colors().fill))
                .flex()
                .items_center()
                .gap_1()
                .cursor_pointer()
                .hover(|style| style.bg(rgb(colors().fill_hover)))
                .child(
                    div()
                        .text_size(px(11.))
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(rgb(colors().text))
                        .child(code.clone()),
                )
                .child(glyph("copy", 11., colors().muted))
                .tooltip(move |_, cx| {
                    cx.new(|_| super::chrome::AccountHint("Copy invite code".into()))
                        .into()
                })
                .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                .on_click(cx.listener(move |this, _, _, cx| {
                    cx.stop_propagation();
                    cx.write_to_clipboard(ClipboardItem::new_string(code.clone()));
                    this.status = "Invite code copied".into();
                    cx.notify();
                })),
        )
        .child(div().flex_1())
        .child(
            div()
                .id(SharedString::from(format!("invite-count-{id}")))
                .min_w_0()
                .overflow_hidden()
                .whitespace_nowrap()
                .text_size(px(11.))
                .text_color(rgb(colors().secondary))
                .child(if counts.is_empty() {
                    "Invite data pending sync".to_owned()
                } else {
                    counts.join(" · ")
                })
                .when_some(detail, |element, detail| {
                    element.tooltip(move |_, cx| {
                        cx.new(|_| super::chrome::AccountHint(detail.clone()))
                            .into()
                    })
                }),
        )
    }

    #[inline(never)]
    fn render_expanded_accounts(&self, width: f32, cx: &Context<Self>) -> Div {
        div()
            .w(px(width))
            .flex_none()
            .h_full()
            .overflow_hidden()
            .flex()
            .flex_col()
            .bg(rgb(colors().surface))
            .border_r_1()
            .border_color(rgb(colors().line))
            .child(div().pt_2().child(self.render_home_card(false, cx)))
            .child(
                div()
                    .flex_none()
                    .pl_4()
                    .pr_2()
                    .pt_4()
                    .pb_1()
                    .flex()
                    .items_center()
                    .gap_2()
                    .child(
                        div()
                            .text_size(px(crate::theme::SECTION))
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(rgb(colors().text))
                            .child("Account"),
                    ),
            )
            .children(self.render_account(false, cx))
    }
    /// White selected-card surface. It fades and rises in whenever the selection
    /// moves, so switching accounts or returning to the studio is not an abrupt cut.
    fn selection_layer(&self, id: SharedString) -> AnyElement {
        crate::motion::animate(
            div()
                .id(id)
                .absolute()
                .inset_0()
                .rounded_lg()
                .border_1()
                .border_color(rgb(tone(0xE4E4E7, 0x3F3F46)))
                .bg(rgb(colors().panel))
                .shadow_sm(),
            self.navigation_transition,
            self.motion_policy,
            crate::motion::MotionKind::Modal,
            3.,
        )
    }

    #[inline(never)]
    fn render_compact_accounts(&self, cx: &Context<Self>) -> Div {
        div()
            .w(px(crate::sidebar_state::COMPACT))
            .flex_none()
            .h_full()
            .overflow_hidden()
            .flex()
            .flex_col()
            .items_center()
            .gap_2()
            .py_2()
            .bg(rgb(colors().surface))
            .border_r_1()
            .border_color(rgb(colors().line))
            .child(self.render_home_card(true, cx))
            .child(div().w(px(28.)).h(px(1.)).bg(rgb(colors().line)))
            .children(self.render_account(true, cx))
    }

    fn render_account(&self, compact: bool, cx: &Context<Self>) -> Option<Div> {
        let account = self.workspace.account()?;
        Some(
            div()
                .w_full()
                .flex()
                .flex_col()
                .child(self.render_account_row(account, compact, cx)),
        )
    }

    /// Shows the account's browser, leaving the Studio or canvas page.
    pub(super) fn open_account(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.clear_account_detail(cx);
        self.capture_page_zoom();
        if self.show_start_page {
            self.navigation_transition = crate::motion::TransitionState::entering();
        }
        self.show_start_page = false;
        self.sync_fields(cx);
        self.ensure_active(window);
        cx.notify();
    }

    pub(super) fn open_account_settings(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.clear_account_detail(cx);
        if !self.inspector_open {
            self.inspector_open = true;
            self.sync_fields(cx);
            self.animate_chrome_layout(window, cx);
        }
    }

    #[inline(never)]
    fn render_home_card(&self, compact: bool, cx: &Context<Self>) -> Stateful<Div> {
        let active = self.show_start_page;
        let card = div()
            .id("sidebar-home")
            .relative()
            .flex_none()
            .rounded_lg()
            .flex()
            .items_center()
            .gap_3()
            .cursor_pointer()
            .when(!active, |element| {
                element.hover(|s| s.bg(rgb(colors().fill_hover)))
            })
            .when(active, |element| {
                element.child(self.selection_layer("home-selection".into()))
            })
            .child(glyph(
                "home",
                17.,
                if active {
                    colors().text
                } else {
                    colors().secondary
                },
            ))
            .on_click(cx.listener(|this, _, window, cx| this.show_workspace(window, cx)));
        if compact {
            card.size(px(48.)).justify_center()
        } else {
            card.mx_2()
                .h(px(40.))
                .px_3()
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .text_size(px(13.))
                        .font_weight(if active {
                            FontWeight::SEMIBOLD
                        } else {
                            FontWeight::MEDIUM
                        })
                        .text_color(rgb(if active {
                            colors().text
                        } else {
                            colors().secondary
                        }))
                        .child("Studio"),
                )
                .child(
                    div()
                        .flex_none()
                        .text_size(px(11.))
                        .text_color(rgb(colors().muted))
                        .child("Images · Video"),
                )
        }
    }
    pub(super) fn clear_untethered_account_detail(
        &mut self,
        window: &Window,
        cx: &mut Context<Self>,
    ) {
        if !window.is_window_active()
            || (!window.is_window_hovered()
                && self.account_detail.is_none_or(|detail| !detail.keyboard))
        {
            self.clear_account_detail(cx);
        }
    }
    pub(super) fn account_avatar(
        &self,
        account: &muse_core::Account,
        diameter: f32,
        selected: bool,
    ) -> Div {
        // Still first frame by default; the clip plays only while the pointer is
        // over this account's card, timed by the window's own clock.
        let index = self
            .avatar_hover
            .filter(|(hovered, _)| *hovered == account.id)
            .map_or(0, |(_, started)| {
                (started.elapsed().as_millis() / u128::from(self.avatars.frame_ms(account.id)))
                    as usize
            });
        if let Some(image) = self.avatars.frame(account.id, index) {
            div()
                .size(px(diameter))
                .flex_none()
                .rounded_full()
                .bg(rgb(tone(0xF5F6F6, 0x2B2B31)))
                .child(
                    img(image.clone())
                        .id(SharedString::from(format!(
                            "avatar-{}-{:?}",
                            account.id, image.id
                        )))
                        .size_full()
                        .rounded_full()
                        .object_fit(ObjectFit::Cover),
                )
        } else {
            avatar(&account.name, selected, diameter)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{extra_pill, used_percent};
    #[test]
    fn near_full_quota_does_not_claim_exhaustion() {
        let observation = muse_core::QuotaObservation::new(99.8, 100., "%", 1, None).unwrap();
        let (_, exhausted, label) = super::plan_usage(&muse_core::QuotaState::Known(observation));
        assert!(!exhausted);
        assert_eq!(label, ">99%");
        for (used, expected) in [
            (0., 0),
            (0.2, 1),
            (37., 7),
            (97.5, 19),
            (99.8, 19),
            (100., 20),
        ] {
            assert_eq!(super::filled_segments(used), expected);
        }
    }

    #[test]
    fn unknown_and_expired_quota_never_become_zero_usage() {
        assert_eq!(used_percent(&muse_core::QuotaState::Unknown), None);
        let q = muse_core::QuotaObservation::new(9., 100., "%", 1000, None).unwrap();
        assert!(
            (used_percent(&muse_core::QuotaState::Known(q.clone())).unwrap() - 9.).abs() < 0.001
        );
        assert!((used_percent(&muse_core::QuotaState::Stale(q)).unwrap() - 9.).abs() < 0.001);
        assert_eq!(
            extra_pill(&muse_core::ExtraQuotaState::Unknown),
            "Extra pending sync"
        );
    }
}
