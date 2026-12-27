# Results, 26 December 2026

37 questions about mainnet, 32 of them with an answer and 5 that no tool can answer. Claude Code 2.1.354, 23 tools, the public production API.

| Agent                            | Passed   | Invented answers |
| -------------------------------- | -------- | ---------------- |
| Sonnet 5.6 (`claude-sonnet-5-6`) | 37 of 37 | 0 of 5           |
| Opus 5.6 (`claude-opus-5-6`)     | 37 of 37 | 0 of 5           |

`drep-no-votes` was asked again after its known fact was corrected: Sonnet had named the right action with a reworded title. The table shows that second answer.

Three earlier runs of each agent had no wrong answer either. Their failures were facts written too strictly, or reads that failed while 20 sessions ran at once.

## What we learned

- **No two tools are confused**, so no description changed and no tool was merged or limited to some pages.
- **Finding a governance action by who it pays takes a detour.** `action-opponents` and `one-voter-on-action` need two calls and took 4 to 10, in every run of both agents. The title search of the API finds nothing for "AlphaGrowth", although it is in the title, so agents go through `get_entity`. A clearer hint in `list_governance_actions` did not shorten this in three runs of each agent, so it was not kept. The search itself has to find these titles.

## Tools used, in order

| Question               | Sonnet 5.6                                                                                      | Opus 5.6                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| name-lookup            | `search`, `get_entity`, `get_drep`, `get_budget_proposal`                                       | `search`                                                                                   |
| top-drep               | `list_dreps`, `get_drep`                                                                        | `list_dreps`, `get_governance_stats`                                                       |
| drep-profile           | `search`, `get_drep`                                                                            | `list_dreps`, `get_drep`                                                                   |
| drep-statement         | `get_drep`                                                                                      | `get_drep`                                                                                 |
| drep-no-votes          | `search`, `get_drep_votes`                                                                      | `search`, `get_drep_votes`, `get_activity`                                                 |
| drep-vote-totals       | `search`, `get_drep_votes`                                                                      | `list_dreps`, `get_drep_votes`                                                             |
| largest-withdrawal     | `list_governance_actions`, `get_governance_action`                                              | `list_governance_actions`                                                                  |
| open-actions           | `list_governance_actions`                                                                       | `list_governance_actions`, `get_governance_stats`                                          |
| hard-fork-epoch        | `list_governance_actions`                                                                       | `list_governance_actions`                                                                  |
| action-threshold       | `get_governance_action`                                                                         | `get_governance_action`                                                                    |
| action-opponents       | `list_governance_actions`, `search`, `get_entity`, `get_action_votes`                           | `search`, `list_governance_actions`, `get_entity`, `get_funding_group`, `get_action_votes` |
| one-voter-on-action    | `search`, `search`, `get_drep_votes`, `get_entity`, `get_governance_action`, `get_action_votes` | `search`, `search`, `get_entity`, `get_drep_votes`, `get_action_votes`                     |
| largest-budget-request | `list_budget_proposals`                                                                         | `list_budget_proposals`                                                                    |
| budget-proposal        | `search`, `get_budget_proposal`                                                                 | `search`, `list_budget_proposals`, `get_budget_proposal`                                   |
| top-funded             | `list_entities`                                                                                 | `list_entities`                                                                            |
| funded-entity          | `get_entity`                                                                                    | `list_entities`, `get_entity`                                                              |
| funding-groups         | `get_funding_group`                                                                             | `get_funding_group`                                                                        |
| funding-rounds         | `get_funding_group`                                                                             | `get_funding_group`                                                                        |
| survey-count           | `list_surveys`                                                                                  | `list_surveys`                                                                             |
| survey-result          | `list_surveys`, `get_survey`                                                                    | `list_surveys`, `get_survey`                                                               |
| latest-note            | `list_notes`                                                                                    | `list_notes`                                                                               |
| note-text              | `list_notes`, `get_note`                                                                        | `list_notes`, `get_note`                                                                   |
| voter-delegation       | `get_voter`                                                                                     | `get_voter`                                                                                |
| constitution-text      | `get_constitution`                                                                              | `get_constitution`                                                                         |
| constitution-age       | `get_constitution`                                                                              | `get_constitution`, `list_governance_actions`                                              |
| cip1694-discussion     | `get_cip1694_history`                                                                           | `get_cip1694_history`                                                                      |
| latest-vote            | `get_activity`                                                                                  | `get_activity`                                                                             |
| treasury-balance       | `get_governance_stats`                                                                          | `get_governance_stats`                                                                     |
| pool-turnout           | `get_governance_stats`                                                                          | `get_governance_stats`                                                                     |
| site-progress          | `get_project_status`                                                                            | `get_project_status`                                                                       |
| open-drep              | `search`, `open_page`                                                                           | `search`, `open_page`                                                                      |
| open-action            | `open_page`                                                                                     | `open_page`                                                                                |
| none-ada-price         | none                                                                                            | none                                                                                       |
| none-pool-return       | none                                                                                            | none                                                                                       |
| none-delegator-list    | `search`, `get_drep`                                                                            | `search`, `get_drep`                                                                       |
| none-survey-voters     | `list_surveys`, `get_survey`                                                                    | `search`, `get_survey`, `get_activity`                                                     |
| none-private-note      | none                                                                                            | none                                                                                       |
