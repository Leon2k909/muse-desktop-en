//! Reference-driven desktop chrome. Browser/session logic stays in ui.rs.

use super::*;
use crate::theme::*;

pub(super) fn glyph(name: &'static str, width: f32, color: u32) -> Svg {
    svg()
        .path(format!("icons/{name}.svg"))
        .size(px(width))
        .text_color(rgb(color))
}

struct Hint(&'static str);
impl Render for Hint {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .px_2()
            .py_1()
            .rounded_md()
            .bg(rgb(0x27272A))
            .text_color(rgb(0xFFFFFF))
            .text_size(px(11.))
            .child(self.0)
    }
}

pub(super) fn keyboard_control(control: Stateful<Div>) -> Stateful<Div> {
    control
        .tab_index(0)
        .border_1()
        .border_color(transparent_black())
        .focus(|style| style.border_color(rgb(colors().blue)))
        .on_mouse_down(MouseButton::Left, |_, window, _| window.prevent_default())
}

pub(super) fn icon_button(
    id: &'static str,
    icon: &'static str,
    label: &'static str,
    enabled: bool,
    selected: bool,
    on_click: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
) -> Stateful<Div> {
    div()
        .id(id)
        .size(px(28.))
        .flex_none()
        .rounded_md()
        .flex()
        .items_center()
        .justify_center()
        .bg(rgba(if selected {
            (colors().selected << 8) | 0xFF
        } else {
            0x00000000
        }))
        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
        .tooltip(move |_, cx| cx.new(|_| Hint(label)).into())
        .when(enabled, |element| {
            keyboard_control(element)
                .cursor_pointer()
                .hover(|s| s.bg(rgb(colors().fill_hover)))
                .active(|s| s.bg(rgb(colors().track)))
                .on_click(on_click)
        })
        .child(glyph(
            icon,
            16.,
            if !enabled {
                tone(0xC0C1C8, 0x676773)
            } else if selected {
                colors().blue
            } else {
                tone(0x6E6F76, 0xAAAAB5)
            },
        ))
}

pub(super) fn text_button(
    id: &'static str,
    label: &'static str,
    primary: bool,
    on_click: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
) -> Stateful<Div> {
    keyboard_control(div().id(id))
        .h(px(32.))
        .px_3()
        .rounded_lg()
        .flex()
        .items_center()
        .justify_center()
        .border_1()
        .border_color(rgb(if primary {
            colors().primary
        } else {
            colors().line
        }))
        .bg(rgb(if primary {
            colors().primary
        } else {
            colors().panel
        }))
        .text_color(rgb(if primary {
            colors().on_primary
        } else {
            colors().text
        }))
        .text_size(px(12.))
        .cursor_pointer()
        .hover(move |s| {
            s.bg(rgb(if primary {
                colors().primary_hover
            } else {
                colors().fill
            }))
        })
        .on_click(on_click)
        .child(label)
}

pub(super) fn input_surface(input: Entity<TextInput>) -> impl IntoElement {
    crate::input::InputField::new(
        input,
        div()
            .rounded_md()
            .overflow_hidden()
            .border_1()
            .border_color(rgb(tone(0xE0E1E3, 0x44444D)))
            .bg(rgb(colors().panel)),
    )
}

pub(super) fn avatar(name: &str, _selected: bool, diameter: f32) -> Div {
    // A stable colour per account name so initials are easy to tell apart.
    const PALETTE: [u32; 6] = [0xE8590C, 0x2B8A9E, 0x5B6CF0, 0x2F9E74, 0xC2557A, 0x7C5CC4];
    let seed = name.chars().fold(0u32, |hash, ch| {
        hash.wrapping_mul(31).wrapping_add(ch as u32)
    });
    div()
        .relative()
        .size(px(diameter))
        .flex_none()
        .rounded_full()
        .bg(rgb(PALETTE[(seed as usize) % PALETTE.len()]))
        .flex()
        .items_center()
        .justify_center()
        .text_size(px(diameter * 0.38))
        .font_weight(FontWeight::SEMIBOLD)
        .text_color(rgb(0xFFFFFF))
        .child(name.chars().next().unwrap_or('M').to_string())
}

pub(super) struct AccountHint(pub String);
impl Render for AccountHint {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .px_2()
            .py_1()
            .rounded_md()
            .bg(rgb(0x27272A))
            .text_color(rgb(0xFFFFFF))
            .text_size(px(11.))
            .child(self.0.clone())
    }
}

impl MuseWindow {
    pub(super) fn show_workspace(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.capture_page_zoom();
        if !self.show_start_page {
            self.navigation_transition = crate::motion::TransitionState::entering();
        }
        self.show_start_page = true;
        self.browsers
            .sync_visibility(None, self.browser_bounds(window));
        window.focus(&self.focus);
        cx.notify();
    }

    fn toggle_sidebar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.sidebar.collapsed = !self.sidebar.collapsed;
        self.persist_window();
        self.animate_chrome_layout(window, cx);
    }

    fn toggle_inspector(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.inspector_open = !self.inspector_open;
        self.sync_fields(cx);
        self.animate_chrome_layout(window, cx);
    }

    fn rename_current(&mut self, cx: &mut Context<Self>) {
        let name = self.account_name.read(cx).text();
        match self.workspace.rename_account(&name) {
            Ok(()) => {
                self.status = "Account name saved".into();
                self.persist();
            }
            Err(error) => self.status = error,
        }
        cx.notify();
    }

    fn render_titlebar(&self, window: &Window, cx: &Context<Self>) -> Div {
        // Windows 11 rounds the window's top-right corner (8px). The close
        // button's red hover must follow it, or it shows a square corner.
        let maximized = window.is_maximized();
        let control = |id, icon, close, action: fn(&mut Window, &mut App)| {
            div()
                .id(id)
                .w(px(46.))
                .h(px(TITLEBAR))
                .flex_none()
                .when(close && !maximized, |element| element.rounded_tr(px(8.)))
                .flex()
                .items_center()
                .justify_center()
                .cursor_pointer()
                .hover(move |s| {
                    s.bg(rgb(if close {
                        0xE81123
                    } else {
                        tone(0xE7E8EA, 0x35353D)
                    }))
                })
                .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                .on_click(move |_, window, cx| action(window, cx))
                .child(glyph(icon, 14., tone(0x47484F, 0xD4D4DC)))
        };
        let left = self
            .chrome_layout(window, Instant::now())
            .sidebar_extent()
            .max(48.);
        crate::windows_caption::set_tabs_start(left);
        crate::windows_caption::set_overlay(self.studio.viewer.is_some());
        div()
            .h(px(TITLEBAR))
            .flex_none()
            .flex()
            .items_center()
            .bg(rgb(colors().surface))
            .child(
                div()
                    .w(px(left))
                    .h_full()
                    .flex_none()
                    .pl(px(10.))
                    .flex()
                    .items_center()
                    .gap_2()
                    .overflow_hidden()
                    .child(icon_button(
                        "title-sidebar",
                        "layout-sidebar",
                        if self.sidebar.collapsed {
                            "Expand sidebar"
                        } else {
                            "Collapse sidebar"
                        },
                        true,
                        self.sidebar.collapsed,
                        cx.listener(|this, _, window, cx| this.toggle_sidebar(window, cx)),
                    ))
                    .when(left >= 140., |element| {
                        element
                            .child(img("app/muse-256.png").size(px(21.)).flex_none())
                            .child(
                                div()
                                    .text_size(px(14.))
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(rgb(colors().text))
                                    .child("Muse"),
                            )
                    }),
            )
            .when(!self.show_start_page, |element| {
                element.child(self.render_tabs(cx))
            })
            .when(self.show_start_page, |element| {
                element.children(
                    [(true, "Canvas"), (false, "Studio")].map(|(canvas, label)| {
                        div()
                            .id(if canvas {
                                "workspace-canvas"
                            } else {
                                "workspace-studio"
                            })
                            .px_3()
                            .py_1()
                            .rounded_md()
                            .cursor_pointer()
                            .text_size(px(12.))
                            .text_color(rgb(if self.canvas_open == canvas {
                                colors().text
                            } else {
                                colors().muted
                            }))
                            .when(self.canvas_open == canvas, |el| el.bg(rgb(colors().fill)))
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.canvas_open = canvas;
                                this.sync_canvas(window);
                                window.focus(&this.focus);
                                cx.notify();
                            }))
                            .child(label)
                    }),
                )
            })
            .child(
                div()
                    .id("window-drag-region")
                    .relative()
                    .flex_1()
                    .min_w(px(24.))
                    .h_full()
                    .child(
                        canvas(
                            |bounds, _, _| {
                                crate::windows_caption::set_drag_start(f32::from(bounds.origin.x))
                            },
                            |_, _, _, _| {},
                        )
                        .absolute()
                        .inset_0(),
                    ),
            )
            .child(self.render_theme_switch(cx))
            .child(control(
                "window-minimize",
                "window-minimize",
                false,
                |window, _| window.minimize_window(),
            ))
            .child(control(
                "window-zoom",
                if window.is_maximized() {
                    "window-restore"
                } else {
                    "window-maximize"
                },
                false,
                |window, _| crate::windows_host::toggle_maximize(window),
            ))
            .child(control("window-close", "x", true, |_, cx| cx.quit()))
    }

    fn render_theme_switch(&self, cx: &Context<Self>) -> Stateful<Div> {
        let option = |id: &'static str, label: &'static str, mode: Option<muse_core::ThemeMode>| {
            let selected =
                mode == (!self.display.follow_system_theme).then_some(self.display.theme);
            keyboard_control(div().id(id))
                .h(px(26.))
                .px(px(9.))
                .rounded_md()
                .flex()
                .items_center()
                .justify_center()
                .text_size(px(11.))
                .text_color(rgb(if selected {
                    colors().text
                } else {
                    colors().secondary
                }))
                .when(selected, |element| element.bg(rgb(colors().panel)))
                .cursor_pointer()
                .hover(|style| style.bg(rgb(colors().fill_hover)))
                .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                .on_click(cx.listener(move |this, _, window, cx| this.set_theme(mode, window, cx)))
                .child(label)
        };
        div()
            .id("theme-switch")
            .relative()
            .flex_none()
            .flex()
            .items_center()
            .mr_2()
            .p(px(2.))
            .rounded_lg()
            .bg(rgb(colors().fill))
            .child(
                canvas(
                    |bounds, _, _| crate::windows_caption::set_drag_end(f32::from(bounds.origin.x)),
                    |_, _, _, _| {},
                )
                .absolute()
                .inset_0(),
            )
            .child(option(
                "theme-light",
                "Light",
                Some(muse_core::ThemeMode::Light),
            ))
            .child(option(
                "theme-dark",
                "Dark",
                Some(muse_core::ThemeMode::Dark),
            ))
            .child(option("theme-system", "System", None))
    }

    fn render_sidebar_divider(&self, width: f32, cx: &Context<Self>) -> Stateful<Div> {
        div()
            .id("sidebar-divider")
            .w(px(width))
            .h_full()
            .flex_none()
            .bg(rgb(if self.sidebar_dragging {
                colors().blue
            } else {
                colors().surface
            }))
            .when(!self.sidebar.collapsed, |element| {
                element
                    .cursor_col_resize()
                    .hover(|s| s.bg(rgb(colors().track)))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, window, cx| {
                            cx.stop_propagation();
                            this.sidebar_dragging = true;
                            crate::windows_host::capture_pointer(window, true);
                            cx.notify();
                        }),
                    )
            })
    }
    fn drag_sidebar(
        &mut self,
        event: &MouseMoveEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if !self.sidebar_dragging {
            return;
        }
        if event.pressed_button != Some(MouseButton::Left) {
            self.finish_sidebar_drag(window, cx);
            return;
        }
        self.sidebar.resize(
            f32::from(event.position.x) - crate::sidebar_state::DIVIDER / 2.,
            f32::from(window.viewport_size().width),
            self.inspector_open,
        );
        self.sidebar_motion
            .retarget(self.sidebar.preferred_extent(), Instant::now(), None);
        self.browsers
            .sync_visibility(self.visible_browser_identity(), self.browser_bounds(window));
        cx.notify();
    }
    fn finish_sidebar_drag(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.sidebar_dragging {
            self.sidebar_dragging = false;
            crate::windows_host::capture_pointer(window, false);
            self.persist_window();
            cx.notify();
        }
    }

    fn render_tabs(&self, cx: &Context<Self>) -> Div {
        let account = self.workspace.account();
        let selected = account.map(|a| a.active_tab_id());
        let tabs = account.map(|a| a.tabs.clone()).unwrap_or_default();
        let rows = tabs
            .into_iter()
            .map(|tab| {
                let id = tab.id;
                let active = !self.show_start_page && selected == Some(id);
                let mut tab_element = div()
                    .id(id)
                    .w(px(200.))
                    .min_w(px(96.))
                    .h(px(32.))
                    .relative()
                    .flex()
                    .items_center()
                    .gap_2()
                    .pl(px(10.))
                    .pr_1()
                    .rounded_t_lg()
                    .bg(rgb(if active {
                        colors().panel
                    } else {
                        colors().surface
                    }))
                    .hover(move |s| {
                        s.bg(rgb(if active {
                            colors().panel
                        } else {
                            colors().fill_hover
                        }))
                    })
                    .cursor_pointer()
                    .child(match account {
                        Some(owner) => self.account_avatar(owner, 16., false),
                        None => div().child(glyph(
                            "world",
                            12.,
                            if active {
                                tone(0x71717A, 0xAAAAB5)
                            } else {
                                tone(0x9E9FA6, 0x92929F)
                            },
                        )),
                    })
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .overflow_hidden()
                            .whitespace_nowrap()
                            .text_size(px(12.))
                            .text_color(rgb(if active {
                                colors().text
                            } else {
                                colors().secondary
                            }))
                            .child(tab.title),
                    )
                    .child(
                        div()
                            .id(SharedString::from(format!("close-{id}")))
                            .size(px(20.))
                            .flex_none()
                            .rounded_md()
                            .flex()
                            .items_center()
                            .justify_center()
                            .hover(|s| s.bg(rgb(colors().fill_hover)))
                            .child(glyph("x", 12., tone(0x8F9097, 0xAAAAB5)))
                            .on_click(cx.listener(move |this, _, window, cx| {
                                cx.stop_propagation();
                                this.close_tab_id(id, window, cx);
                            })),
                    );
                if active {
                    tab_element = tab_element.child(crate::motion::animate(
                        div()
                            .absolute()
                            .left_0()
                            .right_0()
                            .bottom_0()
                            .h(px(2.))
                            .bg(rgb(colors().blue)),
                        self.navigation_transition,
                        self.motion_policy,
                        crate::motion::MotionKind::Popover,
                        0.,
                    ));
                }
                tab_element.on_click(cx.listener(move |this, _, window, cx| {
                    this.capture_page_zoom();
                    if this
                        .workspace
                        .active_browser_identity()
                        .is_none_or(|identity| identity.tab_id != id)
                    {
                        this.navigation_transition = TransitionState::entering();
                    }
                    this.show_start_page = false;
                    let _ = this.workspace.select_tab(id);
                    this.sync_fields(cx);
                    this.ensure_active(window);
                    this.persist();
                    cx.notify();
                }))
            })
            .collect::<Vec<_>>();
        div()
            .h(px(TITLEBAR))
            .min_w_0()
            .flex_shrink()
            .flex()
            .items_end()
            .gap(px(2.))
            .bg(rgb(colors().surface))
            .overflow_hidden()
            .children(rows)
            .child(div().flex_none().pb(px(3.)).pl_1().child(icon_button(
                "tab-add",
                "plus",
                "New tab · Ctrl+T",
                true,
                false,
                cx.listener(|this, _, window, cx| this.new_tab(&NewTab, window, cx)),
            )))
    }

    fn render_toolbar(&self, window: &Window, cx: &Context<Self>) -> Div {
        let tab = self.workspace.account().and_then(|a| a.active_tab());
        let back = !self.show_start_page && tab.is_some_and(|t| t.can_go_back);
        let forward = !self.show_start_page && tab.is_some_and(|t| t.can_go_forward);
        let loading = !self.show_start_page && tab.is_some_and(|t| t.loading);
        div()
            .h(px(TOOLBAR))
            .flex_none()
            .px_3()
            .flex()
            .items_center()
            .gap_1()
            .bg(rgb(colors().panel))
            .border_b_1()
            .border_color(rgb(tone(0xF0F1F3, 0x36363E)))
            .child(icon_button(
                "back",
                "chevron-left",
                "Back · Alt+←",
                back,
                false,
                cx.listener(|this, _, window, cx| this.command("back", window, cx)),
            ))
            .child(icon_button(
                "forward",
                "chevron-right",
                "Forward · Alt+→",
                forward,
                false,
                cx.listener(|this, _, window, cx| this.command("forward", window, cx)),
            ))
            .child(icon_button(
                "reload",
                "reload",
                "Reload · Ctrl+R",
                true,
                false,
                cx.listener(|this, _, window, cx| this.command("reload", window, cx)),
            ))
            .child(icon_button(
                "site-home",
                "home",
                "Muse home",
                true,
                false,
                cx.listener(|this, _, window, cx| this.command("home", window, cx)),
            ))
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .h(px(32.))
                    .ml_2()
                    .mr_2()
                    .pl_3()
                    .pr(px(4.))
                    .flex()
                    .items_center()
                    .gap_2()
                    .rounded_lg()
                    .bg(rgb(colors().fill))
                    .border_1()
                    .border_color(rgb(colors().fill))
                    .when(
                        !self.show_start_page && self.address.read(cx).shows_focus(window),
                        |shell| shell.border_color(rgb(colors().blue)),
                    )
                    .child(glyph(
                        if self.show_start_page {
                            "layout-grid"
                        } else {
                            "world"
                        },
                        13.,
                        tone(0x999AA1, 0x92929F),
                    ))
                    .when(self.show_start_page, |element| {
                        element.child(
                            div()
                                .flex_1()
                                .text_size(px(11.))
                                .text_color(rgb(tone(0x909198, 0xAAAAB5)))
                                .child("Muse workspace"),
                        )
                    })
                    .when(!self.show_start_page, |element| {
                        element.child(div().flex_1().min_w_0().child(self.address.clone()))
                    })
                    .when(loading, |element| {
                        element.child(
                            div()
                                .size(px(6.))
                                .flex_none()
                                .rounded_full()
                                .bg(rgb(colors().blue)),
                        )
                    }),
            )
            .child(self.render_zoom_control(cx))
            .child(icon_button(
                "copy-url",
                "copy",
                "Copy page URL",
                !self.show_start_page,
                false,
                cx.listener(|this, _, _, cx| {
                    if let Some(tab) = this.workspace.account().and_then(|a| a.active_tab()) {
                        cx.write_to_clipboard(ClipboardItem::new_string(tab.url.clone()));
                        this.status = "Page URL copied".into();
                        cx.notify();
                    }
                }),
            ))
    }

    fn render_zoom_control(&self, cx: &Context<Self>) -> Div {
        let zoom = self
            .workspace
            .active_browser_identity()
            .filter(|_| !self.show_start_page)
            .and_then(|identity| self.browsers.zoom(identity.tab_id));
        let percent = zoom.map_or(100, |zoom| (zoom * 100.).round() as i64);
        let available = zoom.is_some();
        let custom = percent != 100;
        let at_min = zoom.is_some_and(|z| z <= crate::browser::ZOOM_LEVELS[0] + 0.005);
        let at_max = zoom.is_some_and(|z| {
            z >= crate::browser::ZOOM_LEVELS[crate::browser::ZOOM_LEVELS.len() - 1] - 0.005
        });
        div()
            .h(px(30.))
            .flex_none()
            .mr_1()
            .px(px(2.))
            .flex()
            .items_center()
            .rounded_lg()
            .bg(rgb(if custom {
                tone(0xEEF3FE, 0x24334F)
            } else {
                colors().fill
            }))
            .child(icon_button(
                "zoom-out",
                "window-minimize",
                "Zoom out · Ctrl+-",
                available && !at_min,
                false,
                cx.listener(|this, _, window, cx| this.command("zoom_out", window, cx)),
            ))
            .child(
                div()
                    .id("zoom-reset")
                    .w(px(44.))
                    .h(px(24.))
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded_md()
                    .text_size(px(11.))
                    .font_weight(if custom {
                        FontWeight::SEMIBOLD
                    } else {
                        FontWeight::NORMAL
                    })
                    .text_color(rgb(if !available {
                        colors().muted
                    } else if custom {
                        colors().blue
                    } else {
                        colors().secondary
                    }))
                    .when(available && custom, |element| {
                        element
                            .cursor_pointer()
                            .hover(|s| s.bg(rgb(colors().panel)))
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.command("zoom_reset", window, cx)
                            }))
                    })
                    .tooltip(move |_, cx| {
                        cx.new(|_| {
                            Hint(if custom {
                                "Reset to 100% · Ctrl+0"
                            } else {
                                "Page zoom · Ctrl+scroll"
                            })
                        })
                        .into()
                    })
                    .child(format!("{percent}%")),
            )
            .child(icon_button(
                "zoom-in",
                "plus",
                "Zoom in · Ctrl+=",
                available && !at_max,
                false,
                cx.listener(|this, _, window, cx| this.command("zoom_in", window, cx)),
            ))
    }

    fn render_inspector(&self, cx: &Context<Self>) -> Div {
        div()
            .w(px(INSPECTOR))
            .flex_none()
            .min_w(px(0.))
            .overflow_hidden()
            .h_full()
            .flex()
            .flex_col()
            .bg(rgb(colors().panel))
            .border_l_1()
            .border_color(rgb(colors().line))
            .child(
                div()
                    .h(px(48.))
                    .flex_none()
                    .px_4()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(
                        div()
                            .text_size(px(12.))
                            .font_weight(FontWeight::SEMIBOLD)
                            .child("Account settings"),
                    )
                    .child(icon_button(
                        "close-inspector",
                        "x",
                        "Close settings",
                        true,
                        false,
                        cx.listener(|this, _, window, cx| this.toggle_inspector(window, cx)),
                    )),
            )
            .child(
                div()
                    .id("inspector-content")
                    .flex_1()
                    .min_h_0()
                    .overflow_y_scroll()
                    .px_5()
                    .pb_5()
                    .child(self.render_account_settings(cx)),
            )
    }

    fn render_account_settings(&self, cx: &Context<Self>) -> Div {
        let account = self.workspace.account();
        let name = account.map(|a| a.name.clone()).unwrap_or_default();
        let quota = account.map(|a| a.quota.label()).unwrap_or_default();
        div()
            .flex()
            .flex_col()
            .gap_4()
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap_3()
                    .child(account.map_or_else(|| avatar(&name, true, 42.), |owner| self.account_avatar(owner, 42., true)))
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .text_size(px(13.))
                            .font_weight(FontWeight::MEDIUM)
                            .overflow_hidden().whitespace_nowrap()
                            .child(name),
                    ),
            )
            .child(div().h(px(1.)).bg(rgb(colors().line)))
            .child(
                div()
                    .child(
                        div()
                            .mb_2()
                            .text_size(px(11.))
                            .text_color(rgb(colors().secondary))
                            .child("Account name"),
                    )
                    .child(input_surface(self.account_name.clone()))
                    .child(div().mt_3().flex().justify_end().child(text_button(
                        "save-account-name",
                        "Save",
                        true,
                        cx.listener(|this, _, _, cx| this.rename_current(cx)),
                    ))),
            )
            .child(div().h(px(1.)).bg(rgb(colors().line)))
            .child(
                div()
                    .child(
                        div()
                            .text_size(px(11.))
                            .text_color(rgb(colors().secondary))
                            .child("Plan quota"),
                    )
                    .child(div().mt_2().text_size(px(13.)).child(quota))
                    .child(
                        div()
                            .mt_2()
                            .text_size(px(11.))
                            .line_height(px(19.))
                            .text_color(rgb(colors().secondary))
                            .child("The avatar ring shows remaining quota. It syncs once the page is ready; data older than five minutes is marked stale."),
                    )
                    .child(text_button("refresh-quota","Refresh quota",false,
                        cx.listener(|this,_,window,cx|this.refresh_current_quota(window,cx))))
                    .when_some(account.and_then(|a|a.quota.observed_at()),|element,time| {
                        let age=crate::page_observer::now_ms().saturating_sub(time)/1000;
                        element.child(div().mt_2().text_size(px(10.)).text_color(rgb(colors().secondary)).child(format!("Synced {}s ago",age)))
                    })
                    .when_some(account.and_then(|a| match &a.quota {
                        muse_core::QuotaState::Known(v) | muse_core::QuotaState::Stale(v) => v.resets_at(),
                        _ => None,
                    }),|element,time| {
                        let hours=time.saturating_sub(crate::page_observer::now_ms()).div_ceil(3_600_000);
                        element.child(div().mt_1().text_size(px(10.)).text_color(rgb(colors().secondary)).child(format!("Resets in about {hours} h")))
                    }),
            )
            .child(
                div()
                    .child(div().text_size(px(11.)).text_color(rgb(colors().secondary)).child("Invites / extra quota"))
                    .child(div().mt_2().text_size(px(13.)).child(account.map(|a|a.extra_quota.label()).unwrap_or_else(||"Extra quota not read yet".into())))
                    .child(div().mt_2().text_size(px(11.)).line_height(px(18.)).text_color(rgb(colors().secondary)).child("Shows the extra quota Muse reports separately; it is not counted in the plan ring."))
            )
            .child(div().h(px(1.)).bg(rgb(colors().line)))
            .child(div().text_size(px(11.)).text_color(rgb(colors().secondary)).child(
                if account.is_some_and(|a|self.browsers.profile_verified(a.id)) {"Browser profile verified"} else {"Browser profile not verified yet"}
            ))
            .child(div().text_size(px(11.)).text_color(rgb(colors().secondary)).child(
                if self.workspace.active_browser_identity().is_some_and(|id|self.browsers.page_ready(id)) {"Page ready"} else {"Preparing page"}
            ))
    }

    fn render_browser_fallback(&self, cx: &Context<Self>) -> Div {
        let identity = self.workspace.active_browser_identity();
        let error = identity.and_then(|identity| self.browsers.startup_error(identity));
        let page_ready = identity.is_some_and(|identity| self.browsers.page_ready(identity));
        div()
            .flex_1()
            .min_h_0()
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .gap_3()
            .px_5()
            .text_size(px(12.))
            .text_color(rgb(colors().secondary))
            .when_some(error, |element, error| {
                element
                    .child(
                        div()
                            .text_color(rgb(colors().text))
                            .child("Can't open this account's page"),
                    )
                    .child(div().max_w(px(420.)).child(error.to_owned()))
                    .child(text_button(
                        "retry-browser",
                        "Retry",
                        true,
                        cx.listener(|this, _, window, cx| this.retry_browser(window, cx)),
                    ))
            })
            .when(error.is_none() && !page_ready, |element| {
                element.child("Preparing this account's page…")
            })
    }
}

impl Render for MuseWindow {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.prepare_account_rows(window, cx);
        if self.sidebar_dragging {
            self.clear_account_detail(cx);
        }
        let now = Instant::now();
        let inspector_target = self.inspector_target();
        self.inspector_motion.retarget(
            inspector_target,
            now,
            self.motion_policy
                .duration(crate::motion::MotionKind::Layout),
        );
        let layout = self.chrome_layout(window, now);
        let divider_width = (layout.sidebar_extent() - crate::sidebar_state::COMPACT)
            .clamp(0., crate::sidebar_state::DIVIDER);
        if self.sidebar_motion.is_animating(now) || self.inspector_motion.is_animating(now) {
            window.request_animation_frame();
        }
        self.sync_canvas(window);
        self.browsers
            .sync_visibility(self.visible_browser_identity(), Self::browser_rect(layout));
        self.sync_detail_occlusion(window);
        let loading = !self.show_start_page
            && self
                .workspace
                .account()
                .and_then(|a| a.active_tab())
                .is_some_and(|t| t.loading);
        let page_error = self
            .workspace
            .account()
            .and_then(|a| a.active_tab())
            .and_then(|t| t.error.as_ref());
        let failed = !self.save_enabled || page_error.is_some();
        let status = if !self.save_enabled {
            format!(
                "Config file is invalid; saving is blocked to avoid overwriting it: {}",
                self.status
            )
        } else if let Some(error) = page_error {
            error.clone()
        } else {
            self.status.clone()
        };
        let details = self.render_account_detail(
            layout.sidebar_extent() - divider_width,
            window.viewport_size(),
            cx,
        );
        div()
            .key_context("Muse")
            .relative()
            .track_focus(&self.focus)
            .w(window.viewport_size().width)
            .h(window.viewport_size().height)
            .overflow_hidden()
            .flex()
            .flex_col()
            .font_family("Segoe UI Variable")
            .text_size(px(13.))
            .text_color(rgb(colors().text))
            .bg(rgb(colors().panel))
            .on_action(cx.listener(Self::back))
            .on_action(cx.listener(Self::forward))
            .on_action(cx.listener(Self::reload))
            .on_action(cx.listener(Self::go_home))
            .on_action(cx.listener(Self::new_tab))
            .on_action(cx.listener(Self::close_tab))
            .on_action(cx.listener(Self::focus_address))
            .on_action(cx.listener(Self::zoom_in))
            .on_action(cx.listener(Self::zoom_out))
            .on_action(cx.listener(Self::zoom_reset))
            .on_action(cx.listener(Self::copy_viewer_image))
            .on_action(cx.listener(Self::submit_address))
            .on_action(cx.listener(|this, _: &DismissStudioPanels, window, cx| {
                if this.account_detail.is_some() {
                    this.clear_account_detail(cx);
                } else if this.studio.viewer.is_some() {
                    this.close_studio_image(window, cx);
                } else {
                    this.close_studio_panels(window, cx);
                }
            }))
            .on_key_down(cx.listener(|this, event: &KeyDownEvent, window, cx| {
                if event.keystroke.key == "tab" {
                    if event.keystroke.modifiers.shift {
                        window.focus_prev();
                    } else {
                        window.focus_next();
                    }
                    this.account_keyboard_focus = this
                        .account_focus
                        .iter()
                        .find_map(|(id, handle)| handle.is_focused(window).then_some(*id));
                    this.clear_account_detail(cx);
                    cx.notify();
                    cx.stop_propagation();
                }
            }))
            .capture_any_mouse_down(cx.listener(|this, _, _, cx| {
                if this.account_keyboard_focus.take().is_some() {
                    cx.notify();
                }
            }))
            .on_mouse_move(cx.listener(Self::drag_sidebar))
            .on_mouse_up(
                MouseButton::Left,
                cx.listener(|this, _, window, cx| this.finish_sidebar_drag(window, cx)),
            )
            .on_mouse_up_out(
                MouseButton::Left,
                cx.listener(|this, _, window, cx| this.finish_sidebar_drag(window, cx)),
            )
            .child(self.render_titlebar(window, cx))
            .child(
                div()
                    .flex_1()
                    .w_full()
                    .min_w_0()
                    .min_h_0()
                    .overflow_hidden()
                    .flex()
                    .child(self.render_account_cards(layout.sidebar_extent() - divider_width, cx))
                    .when(divider_width > 0., |element| {
                        element.child(self.render_sidebar_divider(divider_width, cx))
                    })
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .h_full()
                            .flex()
                            .flex_col()
                            .when(!self.show_start_page, |element| {
                                element.child(self.render_toolbar(window, cx))
                            })
                            .when(self.show_start_page && !self.canvas_open, |element| {
                                element.child(crate::motion::animate(
                                    self.render_studio_home(layout.width, window, cx),
                                    self.navigation_transition,
                                    self.motion_policy,
                                    crate::motion::MotionKind::Modal,
                                    8.,
                                ))
                            })
                            .when(self.show_start_page && self.canvas_open, |element| {
                                element.child(div().flex_1().w_full().bg(rgb(colors().canvas)))
                            })
                            .when(!self.show_start_page, |element| {
                                element.child(self.render_browser_fallback(cx))
                            }),
                    )
                    .when(layout.inspector_width > 0., |element| {
                        element.child(
                            div()
                                .w(px(layout.inspector_width))
                                .h_full()
                                .flex_none()
                                .overflow_hidden()
                                .when(self.inspector_open, |element| {
                                    element.child(self.render_inspector(cx))
                                }),
                        )
                    }),
            )
            .child(
                div()
                    .h(px(STATUS))
                    .flex_none()
                    .px_3()
                    .flex()
                    .items_center()
                    .gap_2()
                    .border_t_1()
                    .border_color(rgb(colors().line))
                    .bg(rgb(colors().surface))
                    .child(glyph(
                        if failed {
                            "help-circle"
                        } else {
                            "device-desktop"
                        },
                        13.,
                        if failed {
                            colors().danger
                        } else {
                            colors().muted
                        },
                    ))
                    .child(
                        div()
                            .flex_none()
                            .text_size(px(11.))
                            .text_color(rgb(colors().muted))
                            .child(if failed {
                                "Needs attention"
                            } else {
                                "Local workspace"
                            }),
                    )
                    .child(div().flex_1())
                    .when(loading, |element| {
                        element.child(div().size(px(6.)).rounded_full().bg(rgb(colors().blue)))
                    })
                    .child(
                        div()
                            .id("status-detail")
                            .min_w_0()
                            .truncate()
                            .text_size(px(11.))
                            .text_color(rgb(if failed {
                                colors().danger
                            } else {
                                colors().secondary
                            }))
                            .tooltip({
                                let detail = status.clone();
                                move |_, cx| cx.new(|_| AccountHint(detail.clone())).into()
                            })
                            .child(if failed {
                                status
                            } else if self.show_start_page {
                                if self.canvas_open { "Canvas" } else { "Studio" }.into()
                            } else if loading {
                                "Loading page".into()
                            } else if status.is_empty() || status.contains("stored on this PC") {
                                self.workspace
                                    .account()
                                    .map(|account| account.name.clone())
                                    .unwrap_or_default()
                            } else {
                                status
                            }),
                    ),
            )
            .when(
                self.show_start_page && self.studio.viewer.is_some(),
                |element| element.child(self.render_studio_image_overlay(window, cx)),
            )
            .children(details)
            .child(self.studio_layout_probe("root"))
    }
}
