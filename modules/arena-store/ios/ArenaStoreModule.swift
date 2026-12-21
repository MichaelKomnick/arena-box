import ExpoModulesCore
import StoreKit

/// How this copy of ArenaBox was installed, signed by Apple (used by src/betaCode.ts): StoreKit 2's
/// AppTransaction. Its environment is "Sandbox" for TestFlight, "Production" for the App Store, and
/// "Xcode" for development builds (signed locally, so the server won't accept those).
public class ArenaStoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ArenaStore")

    // { jws, environment }, { error } when Apple can't give it (offline, signed out), or nil before iOS 16.
    AsyncFunction("appTransaction") { () async -> [String: String]? in
      guard #available(iOS 16.0, *) else { return nil }
      let result: VerificationResult<AppTransaction>
      do {
        result = try await AppTransaction.shared
      } catch {
        do {
          result = try await AppTransaction.refresh()
        } catch {
          return ["error": String(describing: error)]
        }
      }
      switch result {
      case .verified(let t), .unverified(let t, _):
        return ["jws": result.jwsRepresentation, "environment": t.environment.rawValue]
      }
    }
  }
}
