// iOS 27 terminates apps that haven't adopted the UIScene lifecycle
// (crash in _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption).
// Expo SDK 52 / RN 0.76 still use the AppDelegate-only window setup, so this
// plugin adds a scene manifest and a minimal SceneDelegate that adopts the
// window RCTAppDelegate already created, forwards deep links to it, and tells
// React Native when the window changes size (iPad rotation and resizing).
const { withInfoPlist, withAppDelegate } = require('@expo/config-plugins');

const MARKER = '// arenabox: scene lifecycle';

const SCENE_DELEGATE = `
${MARKER}
#import <React/RCTConstants.h>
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

// The window rotated or was resized. With scenes, only the scene delegate hears of it; without
// passing it on, React Native keeps the old size until something else makes it look again.
- (void)windowScene:(UIWindowScene *)windowScene
    didUpdateCoordinateSpace:(id<UICoordinateSpace>)previousCoordinateSpace
        interfaceOrientation:(UIInterfaceOrientation)previousInterfaceOrientation
             traitCollection:(UITraitCollection *)previousTraitCollection
{
  [self windowFrameDidChange];
}

// The same on iOS 26 and later, which replaced the one above.
- (void)windowScene:(UIWindowScene *)windowScene didUpdateEffectiveGeometry:(UIWindowSceneGeometry *)previousEffectiveGeometry
{
  [self windowFrameDidChange];
}

- (void)windowFrameDidChange
{
  // Once now, and once after this pass, in case the window itself hasn't changed size yet.
  // React Native ignores it when nothing changed.
  void (^post)(void) = ^{
    [[NSNotificationCenter defaultCenter] postNotificationName:RCTWindowFrameDidChangeNotification object:nil];
  };
  post();
  dispatch_async(dispatch_get_main_queue(), post);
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
    // It's the end of the file: replace the one from an earlier prebuild, if there is one.
    cfg.modResults.contents = cfg.modResults.contents.split(MARKER)[0].trimEnd() + '\n' + SCENE_DELEGATE;
    return cfg;
  });
};
