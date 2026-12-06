/**
 * @module sidepanel/components/memberExplorer/MfaScanConfirmModal
 * @description The confirmation gate a large group's MFA scan passes through, stating the API calls it costs.
 * @see docs/ux-guidelines.md
 */
import React from 'react';
import Button from '../shared/Button';
import Modal from '../shared/Modal';

interface MfaScanConfirmModalProps {
  isOpen: boolean;
  memberCount: number;
  onCancel: () => void;
  onRunScan: () => void;
}

const MfaScanConfirmModal: React.FC<MfaScanConfirmModalProps> = ({
  isOpen,
  memberCount,
  onCancel,
  onRunScan,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onCancel}
    title="Run MFA scan?"
    footer={
      <>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" onClick={onRunScan}>
          Scan anyway
        </Button>
      </>
    }
  >
    <p className="text-sm text-neutral-600">
      This group has <strong>{memberCount.toLocaleString()}</strong> members. Scanning makes roughly{' '}
      <strong>{memberCount.toLocaleString()}</strong> API calls (one per member) and may take a
      while on large groups. Results are cached until you reload the panel.
    </p>
  </Modal>
);

export default MfaScanConfirmModal;
