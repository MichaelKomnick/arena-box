// iOS 27 terminates apps that haven't adopted the UIScene lifecycle
// (crash in _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption).
// Expo SDK 52 / RN 0.76 still use the AppDelegate-only window setup, so this
// plugin adds a scene manifest and a minimal SceneDelegate that adopts the
// window RCTAppDelegate already created and forwards deep links to it.
const { withInfoPlist, withAppDelegate } = require('@expo/config-plugins');

const MARKER = '// arenabox: scene lifecycle';

const SCENE_DELEGATE = `
${MARKER}
@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation SceneDelegate

- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) return;
  UIWindowScene *windowScene = (UIWindowScene *)scene;
  AppDelegate *app = (AppDelegate *)UIApplication.sharedApplication.delegate;
  UIWindow *window = app.window;
  if (window == nil) {
    window = [[UIWindow alloc] initWithWindowScene:windowScene];
    app.window = window;
  } else {
    window.windowScene = windowScene;
  }
  self.window = window;
  [window makeKeyAndVisible];
  [self forwardURLContexts:connectionOptions.URLContexts];
}

- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  [self forwardURLContexts:URLContexts];
}

- (void)scene:(UIScene *)scene continueUserActivity:(NSUserActivity *)userActivity
{
  id<UIApplicationDelegate> app = UIApplication.sharedApplication.delegate;
  [app application:UIApplication.sharedApplication continueUserActivity:userActivity restorationHandler:^(NSArray *_) {}];
}

- (void)forwardURLContexts:(NSSet<UIOpenURLContext *> *)contexts
{
  id<UIApplicationDelegate> app = UIApplication.sharedApplication.delegate;
  for (UIOpenURLContext *ctx in contexts) {
    NSMutableDictionary *opts = [NSMutableDictionary new];
    if (ctx.options.sourceApplication) opts[UIApplicationOpenURLOptionsSourceApplicationKey] = ctx.options.sourceApplication;
    [app application:UIApplication.sharedApplication openURL:ctx.URL options:opts];
  }
}

@end
`;

module.exports = function withSceneLifecycle(config) {
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: 'SceneDelegate',
          },
        ],
      },
    };
    return cfg;
  });

  return withAppDelegate(config, (cfg) => {
    if (cfg.modResults.language !== 'objcpp' && cfg.modResults.language !== 'objc') {
      throw new Error(`withSceneLifecycle: expected an Objective-C AppDelegate, got ${cfg.modResults.language}`);
    }
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += SCENE_DELEGATE;
    }
    return cfg;
  });
};
