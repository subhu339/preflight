import api from '@forge/api';

const INTROSPECTION_QUERIES = {
  JiraWorkItem: `
    query preflight_schema_JiraWorkItem {
      __type(name: "JiraWorkItem") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  JiraWorkItemComment: `
    query preflight_schema_JiraWorkItemComment {
      __type(name: "JiraWorkItemComment") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  ConfluencePage: `
    query preflight_schema_ConfluencePage {
      __type(name: "ConfluencePage") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  AtlassianUser: `
    query preflight_schema_AtlassianUser {
      __type(name: "AtlassianUser") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  JiraWorkItemHierarchyEdge: `
    query preflight_schema_JiraWorkItemHierarchyEdge {
      __type(name: "JiraWorkItemHierarchyEdge") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  JiraWorkItemCommentsEdge: `
    query preflight_schema_JiraWorkItemCommentsEdge {
      __type(name: "JiraWorkItemCommentsEdge") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  ConfluencePageContributorsEdge: `
    query preflight_schema_ConfluencePageContributorsEdge {
      __type(name: "ConfluencePageContributorsEdge") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  ConfluencePageCreatorEdge: `
    query preflight_schema_ConfluencePageCreatorEdge {
      __type(name: "ConfluencePageCreatorEdge") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  ConfluencePageOwnersEdge: `
    query preflight_schema_ConfluencePageOwnersEdge {
      __type(name: "ConfluencePageOwnersEdge") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  JiraWorkItemHierarchyConnection: `
    query preflight_schema_JiraWorkItemHierarchyConnection {
      __type(name: "JiraWorkItemHierarchyConnection") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  JiraWorkItemCommentsConnection: `
    query preflight_schema_JiraWorkItemCommentsConnection {
      __type(name: "JiraWorkItemCommentsConnection") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  ConfluencePageContributorsConnection: `
    query preflight_schema_ConfluencePageContributorsConnection {
      __type(name: "ConfluencePageContributorsConnection") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  ConfluencePageCreatorConnection: `
    query preflight_schema_ConfluencePageCreatorConnection {
      __type(name: "ConfluencePageCreatorConnection") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
  ConfluencePageOwnersConnection: `
    query preflight_schema_ConfluencePageOwnersConnection {
      __type(name: "ConfluencePageOwnersConnection") {
        name
        fields {
          name
          type {
            name
            kind
            ofType {
              name
              kind
              ofType {
                name
                kind
              }
            }
          }
        }
      }
    }
  `,
};

async function runIntrospection() {
  const results = {};
  
  for (const [typeName, query] of Object.entries(INTROSPECTION_QUERIES)) {
    try {
      console.log(`\n=== Introspecting ${typeName} ===`);
      const response = await api.asUser().requestTeamworkGraph(query);
      const data = await response.json();
      
      if (data.errors?.length) {
        console.error(`Errors for ${typeName}:`, JSON.stringify(data.errors, null, 2));
        results[typeName] = { errors: data.errors };
      } else {
        const typeData = data.data?.__type;
        if (typeData) {
          console.log(`Fields for ${typeName}:`);
          typeData.fields?.forEach(f => {
            const typeInfo = f.type;
            let typeStr = typeInfo?.name || typeInfo?.kind;
            if (typeInfo?.ofType) {
              typeStr = `${typeInfo.kind}(${typeInfo.ofType.name || typeInfo.ofType.kind})`;
              if (typeInfo.ofType.ofType) {
                typeStr = `${typeInfo.kind}(${typeInfo.ofType.kind}(${typeInfo.ofType.ofType.name || typeInfo.ofType.ofType.kind}))`;
              }
            }
            console.log(`  ${f.name}: ${typeStr}`);
          });
          results[typeName] = typeData;
        } else {
          console.log(`No data returned for ${typeName}`);
          results[typeName] = { data: null };
        }
      }
    } catch (err) {
      console.error(`Exception for ${typeName}:`, err.message);
      results[typeName] = { exception: err.message };
    }
  }
  
  console.log('\n=== FULL INTROSPECTION RESULTS ===');
  console.log(JSON.stringify(results, null, 2));
  return results;
}

runIntrospection().catch(console.error);