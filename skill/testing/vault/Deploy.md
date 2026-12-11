# Deploy process

How a change gets from a merged pull request to production.

```mermaid
%% CanvasFlow link c0ffee42 (keeps this chart tied to its canvas)
flowchart TD
    Merge([PR merged])
    Build[Build and run tests]
    Passed{Tests pass?}
    Fix[Fix the build]
    subgraph Release["Release"]
        Staging[Deploy to staging]
        Smoke{Smoke tests OK?}
        Prod[Deploy to production]
    end
    Live([Live])
    Merge --> Build
    Build --> Passed
    Passed -->|yes| Staging
    Passed -.->|no| Fix
    Fix --> Build
    Staging --> Smoke
    Smoke -->|yes| Prod
    Smoke -.->|no| Fix
    Prod --> Live
    style Live stroke:#44cf6e,fill:#44cf6e22
```

## Notes

- Staging is reset every night.
- A failed smoke test goes back to "Fix the build", same as a failed build.
