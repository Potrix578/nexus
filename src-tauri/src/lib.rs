mod commands;
mod event_bridge;

use std::path::PathBuf;
use std::sync::Arc;

use nexus_core::NexusApplication;
use tauri::{Manager, RunEvent};

use crate::event_bridge::TauriEventBridge;

fn resolve_data_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("NEXUS")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "nexus_core=info,nexus_desktop=info".into()),
        )
        .try_init();

    let data_dir = resolve_data_dir();
    let app_core = Arc::new(
        NexusApplication::initialize(data_dir)
            .expect("failed to initialize NEXUS core application"),
    );

    let core_for_setup = Arc::clone(&app_core);
    let core_for_exit = Arc::clone(&app_core);

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(app_core)
        .setup(move |app| {
            let bridge = Arc::new(TauriEventBridge::new(app.handle().clone()));
            core_for_setup.register_event_sink(bridge);

            // Trigger non-blocking initial agent executable detection on startup
            let bg_core = Arc::clone(&core_for_setup);
            tauri::async_runtime::spawn(async move {
                let _ = bg_core.detect_agents().await;
            });

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("NEXUS — Agent Development Environment");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_startup_recovery,
            commands::get_settings,
            commands::update_settings,
            commands::export_nexus_backup,
            commands::import_nexus_backup,
            commands::check_git_installation,
            commands::list_workspaces,
            commands::add_workspace,
            commands::remove_workspace,
            commands::update_workspace_policy,
            commands::inspect_workspace_git,
            commands::list_workspace_files,
            commands::read_workspace_file,
            commands::write_workspace_file,
            commands::search_workspace_files,
            commands::scan_listening_ports,
            commands::detect_agents,
            commands::list_agent_profiles,
            commands::save_agent_profile,
            commands::delete_agent_profile,
            commands::list_missions,
            commands::get_mission_detail,
            commands::create_mission,
            commands::update_mission,
            commands::delete_mission,
            commands::clone_mission,
            commands::create_task,
            commands::update_task,
            commands::delete_task,
            commands::update_task_positions,
            commands::add_task_dependency,
            commands::remove_task_dependency,
            commands::list_mission_runs,
            commands::start_mission,
            commands::recover_mission,
            commands::pause_mission,
            commands::resume_mission,
            commands::stop_mission,
            commands::pause_task,
            commands::resume_task,
            commands::retry_task,
            commands::cancel_task,
            commands::list_sessions,
            commands::get_session,
            commands::send_session_instruction,
            commands::terminate_session,
            commands::resume_session,
            commands::list_worktrees,
            commands::create_worktree,
            commands::get_worktree_setup_config,
            commands::save_worktree_setup_config,
            commands::open_context_externally,
            commands::inspect_workspace_diff,
            commands::get_git_context_status,
            commands::git_stage_files,
            commands::git_unstage_files,
            commands::git_discard_file,
            commands::git_commit_changes,
            commands::git_push_branch,
            commands::git_pull_branch,
            commands::git_fetch_remote,
            commands::git_recent_commits,
            commands::git_open_pull_request,
            commands::list_workspace_file_index,
            commands::detect_project_scripts,
            commands::create_workspace_file,
            commands::create_workspace_dir,
            commands::rename_workspace_path,
            commands::delete_workspace_path,
            commands::git_list_branches,
            commands::git_checkout_branch,
            commands::git_create_branch,
            commands::git_list_stashes,
            commands::git_stash_push,
            commands::git_stash_pop,
            commands::git_inspect_commit_diff,
            commands::open_external_url,
            commands::list_prompt_templates,
            commands::save_prompt_template,
            commands::delete_prompt_template,
            commands::refresh_worktree_status,
            commands::inspect_worktree_diff,
            commands::check_worktree_conflicts,
            commands::cleanup_worktree,
            commands::integrate_worktree,
            commands::create_terminal,
            commands::write_terminal,
            commands::resize_terminal,
            commands::close_terminal,
            commands::list_terminals,
            commands::get_terminal_scrollback,
            commands::list_approvals,
            commands::resolve_approval,
            commands::query_execution_events,
        ])
        .build(tauri::generate_context!())
        .expect("error while building NEXUS Tauri application");

    app.run(move |_app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            tauri::async_runtime::block_on(core_for_exit.shutdown());
        }
    });
}
