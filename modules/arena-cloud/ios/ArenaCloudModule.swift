import CloudKit
import ExpoModulesCore
import UIKit

/// The iCloud side of the backup (used by src/cloud/icloud.ts). Everything is one record in the
/// person's own private iCloud database: the backup file ("data") and its version ("rev").
///
/// Saving only works on top of the version last fetched here (head or read). If another device
/// saved meanwhile, iCloud refuses (CHANGED) and nothing is overwritten.
public class ArenaCloudModule: Module {
  private let recordID = CKRecord.ID(recordName: "collection")
  private var database: CKDatabase { CKContainer(identifier: "iCloud.com.arenabox.app").privateCloudDatabase }
  /// The record as last fetched or saved: what the next save builds on. nil: there isn't one.
  private var record: CKRecord?

  public func definition() -> ModuleDefinition {
    Name("ArenaCloud")

    // The saved version's id, or nil when nothing is saved. Small: doesn't download the file.
    AsyncFunction("head") { () async throws -> String? in
      try await self.fetch(["rev"])?["rev"] as? String
    }

    // The saved backup file's text, or nil when nothing is saved.
    AsyncFunction("read") { () async throws -> String? in
      guard let url = (try await self.fetch(["rev", "data"])?["data"] as? CKAsset)?.fileURL else { return nil }
      return try String(contentsOf: url, encoding: .utf8)
    }

    // Save a new version on top of the one last fetched.
    AsyncFunction("write") { (rev: String, text: String) async throws in
      // Keep running for a moment if the person leaves the app mid-save.
      let task = await MainActor.run { UIApplication.shared.beginBackgroundTask() }
      defer { DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(task) } }
      let file = FileManager.default.temporaryDirectory.appendingPathComponent("arenabox-cloud-\(rev).json")
      defer { try? FileManager.default.removeItem(at: file) }
      do {
        try text.write(to: file, atomically: true, encoding: .utf8)
        let saving = self.record ?? CKRecord(recordType: "Backup", recordID: self.recordID)
        saving["rev"] = rev
        saving["data"] = CKAsset(fileURL: file)
        let result = try await self.database.modifyRecords(saving: [saving], deleting: [], savePolicy: .ifServerRecordUnchanged, atomically: false)
        guard let saved = result.saveResults[self.recordID] else { throw CKError(.internalError) }
        self.record = try saved.get()
      } catch {
        self.record = nil // it may hold the changes that weren't saved; fetch again before the next try
        throw Self.explain(error)
      }
    }

    // Delete the backup from iCloud.
    AsyncFunction("remove") { () async throws in
      do {
        _ = try await self.database.deleteRecord(withID: self.recordID)
      } catch let error as CKError where error.code == .unknownItem {
        // Already gone.
      } catch {
        throw Self.explain(error)
      }
      self.record = nil
    }
  }

  /// Fetch some of the record's fields, and remember it for the next save.
  private func fetch(_ keys: [String]) async throws -> CKRecord? {
    do {
      guard let result = try await database.records(for: [recordID], desiredKeys: keys)[recordID] else { throw CKError(.internalError) }
      record = try result.get()
    } catch let error as CKError where error.code == .unknownItem {
      record = nil
    } catch {
      throw Self.explain(error)
    }
    return record
  }

  /// iCloud's error as one of the codes src/cloud/icloud.ts knows.
  private static func explain(_ error: Error) -> Exception {
    let code: String
    switch (error as? CKError)?.code {
    case .serverRecordChanged: code = "CHANGED"
    case .networkUnavailable, .networkFailure, .serviceUnavailable, .requestRateLimited, .zoneBusy, .serverResponseLost: code = "OFFLINE"
    case .notAuthenticated, .accountTemporarilyUnavailable: code = "SIGNED_OUT"
    case .quotaExceeded: code = "FULL"
    default: code = "FAILED"
    }
    return Exception(name: "ArenaCloud", description: "\(error)", code: code)
  }
}
