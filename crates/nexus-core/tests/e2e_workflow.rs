use std::path::{Path, PathBuf};

use nexus_core::models::SavePromptTemplateInput;
use nexus_core::NexusApplication;
use tempfile::tempdir;

#[tokio::test]
#[ignore = "Exercises live host environment and real NEXUS Git repository worktree lifecycle"]
async fn live_nexus_repo_e2e_smoke() {
    let repo_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .to_path_buf();
    assert!(repo_root.join(".git").exists(), "expected real git repo at {}", repo_root.display());

    let tmp_data = tempdir().unwrap();
    let app = NexusApplication::initialize(tmp_data.path().to_path_buf()).unwrap();

    // 1. Real agent detection on this machine
    let agents = app.detect_agents().await.unwrap();
    println!("=== DETECTED AGENTS ({}) ===", agents.len());
    for a in &agents {
        println!(
            "  - {} [{}]: installed={}, version={:?}, path={:?}",
            a.agent_name,
            a.provider.as_str(),
            a.installed,
            a.version,
            a.executable_path
        );
    }

    // 2. Register real NEXUS repository
    let ws = app
        .workspaces
        .add_workspace(&repo_root.to_string_lossy(), None)
        .await
        .unwrap();
    println!("=== WORKSPACE REGISTERED: {} ({}) ===", ws.name, ws.root_path);
    assert_eq!(ws.default_branch.as_deref(), Some("main"));

    // 3. Real file index & auto-detected scripts
    let files = app.workspaces.list_all_file_paths(&ws.id, None, 2500).unwrap();
    println!("=== FILE INDEX: {} files indexed ===", files.len());
    assert!(files.iter().any(|f| f == "src/App.tsx"));
    assert!(files.iter().any(|f| f == "public/nexus-icon.svg"));

    let scripts = app.workspaces.detect_project_scripts(&ws.id, None).unwrap();
    println!(
        "=== DETECTED SCRIPTS ({}): {:?} ===",
        scripts.len(),
        scripts.iter().map(|s| &s.name).collect::<Vec<_>>()
    );
    assert!(scripts.iter().any(|s| s.name == "dev" && s.source == "package.json"));
    assert!(scripts.iter().any(|s| s.name == "cargo test" && s.source == "Cargo.toml"));

    // 4. Branches & Recent Commits & Commit Diff
    let branches = app.git_list_branches(&ws.id, None).await.unwrap();
    assert!(branches.iter().any(|b| b.name == "main" && b.is_current));

    let commits = app.git_recent_commits(&ws.id, None, 5).await.unwrap();
    assert!(!commits.is_empty());
    println!(
        "=== LATEST COMMIT: {} {} ===",
        commits[0].short_hash, commits[0].subject
    );
    let commit_diff = app
        .git_inspect_commit_diff(&ws.id, None, &commits[0].hash)
        .await
        .unwrap();
    println!("=== INITIAL COMMIT DIFF FILES: {} ===", commit_diff.files.len());
    assert!(!commit_diff.files.is_empty());

    // 5. Real isolated Git worktree + File CRUD + Diff + Stash + Commit + Clean Removal
    let wt_resp = app
        .create_worktree(&ws.id, "e2e-live-smoke", Some("main"))
        .await
        .unwrap();
    let wt = wt_resp.worktree;
    println!("=== CREATED ISOLATED WORKTREE: {} @ {} ===", wt.branch_name, wt.path);
    assert!(Path::new(&wt.path).exists());

    // Confined File CRUD inside the isolated worktree
    app.workspaces
        .create_directory(&ws.id, "smoke-dir", Some(&wt.id))
        .unwrap();
    app.workspaces
        .create_file(&ws.id, "smoke-dir/check.txt", "live e2e ok\n", Some(&wt.id))
        .unwrap();
    app.workspaces
        .rename_path(
            &ws.id,
            "smoke-dir/check.txt",
            "smoke-dir/verified.txt",
            Some(&wt.id),
        )
        .unwrap();

    // Git Context Status & Diff inside isolated worktree
    let wt_status = app
        .get_git_context_status(&ws.id, Some(&wt.id))
        .await
        .unwrap();
    assert!(wt_status.files.iter().any(|f| f.path == "smoke-dir/verified.txt"));

    let wt_diff = app.inspect_worktree_diff(&wt.id).await.unwrap();
    assert!(wt_diff.files.iter().any(|f| f.path == "smoke-dir/verified.txt"));

    // Stash push + list + pop inside isolated worktree
    app.git_stash_push(&ws.id, Some(&wt.id), Some("e2e stash"))
        .await
        .unwrap();
    let stashes = app.git_list_stashes(&ws.id, Some(&wt.id)).await.unwrap();
    assert!(!stashes.is_empty());
    app.git_stash_pop(&ws.id, Some(&wt.id), Some(&stashes[0].reference))
        .await
        .unwrap();
    assert!(Path::new(&wt.path).join("smoke-dir/verified.txt").is_file());

    // Commit inside isolated worktree, inspect commit diff, and cleanly remove worktree + branch
    let sha = app
        .git_commit_changes(&ws.id, Some(&wt.id), "test: e2e smoke verification", true)
        .await
        .unwrap();
    println!("=== COMMITTED IN WORKTREE: {} ===", sha);
    let wt_commit_diff = app
        .git_inspect_commit_diff(&ws.id, Some(&wt.id), &sha)
        .await
        .unwrap();
    assert_eq!(wt_commit_diff.files.len(), 1);
    assert_eq!(wt_commit_diff.files[0].path, "smoke-dir/verified.txt");

    // Cleanly remove isolated worktree & temporary branch
    app.cleanup_worktree(&wt.id, true, false, None).await.unwrap();
    assert!(!Path::new(&wt.path).exists());

    // 6. SQLite Prompt Library round-trip
    let seeded = app.list_prompt_templates().unwrap();
    assert!(seeded.len() >= 5);
    let custom = app
        .save_prompt_template(SavePromptTemplateInput {
            id: None,
            title: "Live Smoke Prompt".into(),
            category: "testing".into(),
            body: "Verify all tests pass".into(),
        })
        .unwrap();
    app.delete_prompt_template(&custom.id).unwrap();

    // 7. Real listening ports scan
    let ports = app.scan_listening_ports().await;
    println!("=== LISTENING PORTS SCANNED: {} ===", ports.len());

    app.shutdown().await;
    println!("=== LIVE E2E VERIFICATION PASSED 100% ===");
}
